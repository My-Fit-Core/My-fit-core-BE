-- 2026-12-02 이슈 #3: AI 서버 v1 분석 계약(My-fit-core-ai app/schemas.py AnalyzeRequest·AnalyzeResult) 연결.
-- 기존 pull 방식(claim_analysis_job, lease_token, /internal/analysis-jobs/{jobId}/result)은 그대로 둔다.
-- 새 경로: 백엔드가 작업을 직접 임대(lease)하고 AI 서버에 보낸다. AI 콜백에는 event_id·attempt·lease_token이 없으므로
-- 이 값들은 dispatch 행에 서버가 저장해 두고, 콜백 처리 때 서버가 다시 꺼낸다(기존 apply_analysis_result 검증은 그대로).
-- 임베딩은 비공개 초안 테이블에 두고, 확정한 옷에만 garment_embeddings로 옮긴다. 제외한 초안의 벡터는 지운다.
-- 기존 migration은 고치지 않는다. 새 테이블·함수·트리거만 더한다.

-- 1. AI 작업 대응표. ai_job_id는 AI 서버에 보내는 job_id다(회차마다 새 값). 서버 전용.
create table public.analysis_ai_dispatches (
 ai_job_id uuid primary key default gen_random_uuid(),
 user_id uuid not null references public.profiles(id) on delete cascade,
 job_id uuid not null references public.analysis_jobs(id) on delete cascade,
 batch_id uuid not null,
 attempt integer not null check(attempt>=1),
 lease_token uuid not null,
 event_id uuid not null unique default gen_random_uuid(),
 items jsonb not null check(jsonb_typeof(items)='array' and jsonb_array_length(items) between 1 and 6),
 status text not null default 'dispatching' check(status in ('dispatching','accepted','dispatch_failed','expired','completed')),
 error_code text check(error_code is null or length(error_code) between 1 and 100),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(job_id,attempt)
);
alter table public.analysis_ai_dispatches enable row level security;
revoke all on public.analysis_ai_dispatches from public,anon,authenticated;
grant all on public.analysis_ai_dispatches to service_role;

-- 2. 초안 임베딩. 초안 하나에 벡터 하나. 서버 전용(사용자 응답에 넣지 않는다).
create table public.garment_draft_embeddings (
 draft_id uuid primary key,
 user_id uuid not null,
 model_version text not null check(model_version ~ '^[A-Za-z0-9._:-]{1,100}$'),
 embedding real[] not null check(array_ndims(embedding)=1 and cardinality(embedding) between 1 and 4096),
 created_at timestamptz not null default now(),
 foreign key(user_id,draft_id) references public.garment_drafts(user_id,id) on delete cascade
);
alter table public.garment_draft_embeddings enable row level security;
revoke all on public.garment_draft_embeddings from public,anon,authenticated;
grant all on public.garment_draft_embeddings to service_role;

-- 사용자 응답과 같은 모양의 작업 JSON(create_my_analysis_job 응답과 같은 키).
create function public.g13_analysis_job_json(j public.analysis_jobs) returns jsonb
language sql stable set search_path='' as $$
 select jsonb_build_object('id',j.id,'batch_id',j.batch_id,'status',j.status,'attempt',j.attempt,'max_attempts',j.max_attempts,
  'progress',j.progress,'stage',j.stage,'error_code',j.error_code,'created_at',j.created_at,'updated_at',j.updated_at,
  'completed_at',j.completed_at)
$$;

-- 3. 보내기 시작: queued 작업 하나를 임대하고 업로드 대상 6개를 만든다.
-- queued가 아니면 아무것도 바꾸지 않고 현재 작업을 돌려준다(같은 Idempotency-Key 재요청, pull worker와의 경합).
create function public.begin_analysis_ai_dispatch(p_job_id uuid,p_lease_seconds integer)
returns jsonb language plpgsql security definer set search_path='' as $$
declare j public.analysis_jobs; source_key text; prefix text; items jsonb; d public.analysis_ai_dispatches;
begin
 if p_job_id is null or p_lease_seconds is null or p_lease_seconds not between 60 and 900
 then raise exception 'invalid_dispatch' using errcode='22023'; end if;
 select * into j from public.analysis_jobs where id=p_job_id for update;
 if not found then raise exception 'job_not_found' using errcode='P0002'; end if;
 if j.status<>'queued' or j.available_at>now() or j.attempt>=j.max_attempts then
  return jsonb_build_object('dispatched',false,'job',public.g13_analysis_job_json(j));
 end if;
 select object_key into source_key from public.garment_assets
 where user_id=j.user_id and batch_id=j.batch_id and kind='source' and verified_at is not null and deleted_at is null;
 if source_key is null then raise exception 'source_asset_not_ready' using errcode='P0001'; end if;
 prefix:=j.user_id::text||'/'||j.batch_id::text||'/cutouts/';
 select jsonb_agg(jsonb_build_object('client_item_key','item-'||n,'item_index',n,'object_key',prefix||'item-'||n||'.png') order by n)
 into items from generate_series(0,5) n;
 update public.analysis_jobs set status='running',attempt=attempt+1,lease_token=gen_random_uuid(),
  lease_expires_at=now()+make_interval(secs=>p_lease_seconds),progress=0,stage=null,error_code=null
 where id=j.id returning * into j;
 insert into public.analysis_ai_dispatches(user_id,job_id,batch_id,attempt,lease_token,items)
 values(j.user_id,j.id,j.batch_id,j.attempt,j.lease_token,items) returning * into d;
 return jsonb_build_object('dispatched',true,'ai_job_id',d.ai_job_id,'job',public.g13_analysis_job_json(j),
  'source_object_key',source_key,'items',d.items);
end $$;

-- 4. 보내기 결과 기록. 실패면 그 회차가 아직 진행 중일 때만 작업을 재시도 가능한 실패로 바꾼다.
-- 콜백이 먼저 도착해 이미 끝난 회차는 건드리지 않는다.
create function public.finish_analysis_ai_dispatch(p_ai_job_id uuid,p_accepted boolean,p_error_code text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare d public.analysis_ai_dispatches; j public.analysis_jobs;
begin
 if p_ai_job_id is null or p_accepted is null
 or (not p_accepted and coalesce(p_error_code,'') not in ('WORKER_TIMEOUT','MODEL_UNAVAILABLE','STORAGE_UNAVAILABLE','INTERNAL_ERROR'))
 then raise exception 'invalid_dispatch' using errcode='22023'; end if;
 select * into d from public.analysis_ai_dispatches where ai_job_id=p_ai_job_id for update;
 if not found then raise exception 'job_not_found' using errcode='P0002'; end if;
 select * into j from public.analysis_jobs where id=d.job_id for update;
 if p_accepted then
  update public.analysis_ai_dispatches set status='accepted',updated_at=now() where ai_job_id=d.ai_job_id and status='dispatching';
 elsif j.status='running' and j.attempt=d.attempt and j.lease_token=d.lease_token then
  update public.analysis_jobs set status='failed',error_code=p_error_code,progress=0,stage=null,
   lease_token=null,lease_expires_at=null,completed_at=now() where id=j.id returning * into j;
  update public.garment_batches set status='failed' where id=j.batch_id and status='processing';
  update public.analysis_ai_dispatches set status='dispatch_failed',error_code=p_error_code,updated_at=now() where ai_job_id=d.ai_job_id;
 end if;
 return jsonb_build_object('job',public.g13_analysis_job_json(j));
end $$;

-- 5. 콜백이 끝내 오지 않은 회차: 임대가 끝났으면 재시도 가능한 WORKER_TIMEOUT 실패로 바꾼다.
-- pull worker가 없는 v1 경로에서는 다른 정리 주체가 없다. 작업 조회 때 BFF가 부른다.
create function public.expire_analysis_ai_dispatch(p_job_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare j public.analysis_jobs; d public.analysis_ai_dispatches;
begin
 if p_job_id is null then raise exception 'invalid_dispatch' using errcode='22023'; end if;
 select * into j from public.analysis_jobs where id=p_job_id for update;
 if not found then raise exception 'job_not_found' using errcode='P0002'; end if;
 select * into d from public.analysis_ai_dispatches where job_id=j.id and attempt=j.attempt for update;
 if j.status<>'running' or j.lease_expires_at>now() or d.ai_job_id is null or d.lease_token is distinct from j.lease_token then
  return jsonb_build_object('expired',false,'job',public.g13_analysis_job_json(j));
 end if;
 update public.analysis_jobs set status='failed',error_code='WORKER_TIMEOUT',stage=null,
  lease_token=null,lease_expires_at=null,completed_at=now() where id=j.id returning * into j;
 update public.garment_batches set status='failed' where id=j.batch_id and status='processing';
 update public.analysis_ai_dispatches set status='expired',error_code='WORKER_TIMEOUT',updated_at=now() where ai_job_id=d.ai_job_id;
 return jsonb_build_object('expired',true,'job',public.g13_analysis_job_json(j));
end $$;

-- 6. 콜백 전처리용 조회. 내부 값(event_id·attempt·lease_token)은 서버가 저장한 값만 쓴다.
create function public.get_analysis_ai_dispatch(p_ai_job_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare d public.analysis_ai_dispatches;
begin
 if p_ai_job_id is null then raise exception 'invalid_dispatch' using errcode='22023'; end if;
 select * into d from public.analysis_ai_dispatches where ai_job_id=p_ai_job_id;
 if not found then raise exception 'job_not_found' using errcode='P0002'; end if;
 return jsonb_build_object('ai_job_id',d.ai_job_id,'job_id',d.job_id,'user_id',d.user_id,'batch_id',d.batch_id,
  'attempt',d.attempt,'lease_token',d.lease_token,'event_id',d.event_id,'items',d.items,'status',d.status);
end $$;

-- 7. 결과 적용: 기존 apply_analysis_result를 저장된 event_id·attempt·lease_token으로 부른다(같은 트랜잭션).
-- style_scores([{style_id,score}])는 aesthetics.style_id로 aesthetic_scores([{aesthetic_id,score}])로 바꾼다.
-- 확정 RPC가 이 값을 garment_aesthetic_scores로 옮기고, AI 추천 어댑터가 다시 style_id로 바꿔 보낸다.
-- p_embeddings: {"<item_index>": [512개 숫자]}. 처음 적용될 때만 초안에 붙인다(재전송은 applied=false).
create function public.apply_analysis_ai_result(
 p_ai_job_id uuid,p_payload_hash text,p_status text,p_model_versions jsonb,p_items jsonb,p_errors jsonb,
 p_embedding_model text,p_embeddings jsonb
) returns jsonb language plpgsql security definer set search_path='' as $$
declare d public.analysis_ai_dispatches; converted jsonb:='[]'::jsonb; item jsonb; attrs jsonb; scores jsonb; response jsonb;
 e record;
begin
 if p_ai_job_id is null or jsonb_typeof(p_items) is distinct from 'array' or jsonb_typeof(p_embeddings) is distinct from 'object'
 or (p_embedding_model is not null and p_embedding_model !~ '^[A-Za-z0-9._:-]{1,100}$')
 or (p_embedding_model is null and exists(select 1 from jsonb_object_keys(p_embeddings)))
 then raise exception 'invalid_callback' using errcode='22023'; end if;
 for e in select key,value from jsonb_each(p_embeddings) loop
  if e.key!~'^[0-5]$' or jsonb_typeof(e.value) is distinct from 'array' or jsonb_array_length(e.value)<>512
  or exists(select 1 from jsonb_array_elements(e.value) x where jsonb_typeof(x)<>'number' or abs((x#>>'{}')::numeric)>1.001)
  or not exists(select 1 from jsonb_array_elements(p_items) i where i->>'item_index'=e.key)
  then raise exception 'invalid_embedding' using errcode='22023'; end if;
 end loop;
 select * into d from public.analysis_ai_dispatches where ai_job_id=p_ai_job_id for update;
 if not found then raise exception 'job_not_found' using errcode='P0002'; end if;
 for item in select value from jsonb_array_elements(p_items) loop
  attrs:=item->'attributes';
  if jsonb_typeof(attrs)='object' and attrs?'style_scores' then
   select coalesce(jsonb_agg(jsonb_build_object('aesthetic_id',a.id,'score',s.score) order by a.style_id),'[]'::jsonb) into scores
   from (select (x->>'style_id')::integer as style_id,max((x->>'score')::numeric) as score
         from jsonb_array_elements(case when jsonb_typeof(attrs->'style_scores')='array' then attrs->'style_scores' else '[]'::jsonb end) x
         where jsonb_typeof(x->'style_id')='number' and (x->>'style_id')~'^[0-9]{1,3}$'
          and jsonb_typeof(x->'score')='number' and (x->>'score')::numeric between 0 and 1
         group by 1) s
   join public.aesthetics a on a.style_id=s.style_id;
   attrs:=(attrs-'style_scores')||jsonb_build_object('aesthetic_scores',scores);
   item:=jsonb_set(item,'{attributes}',attrs);
  end if;
  converted:=converted||jsonb_build_array(item);
 end loop;
 response:=public.apply_analysis_result(d.event_id,d.job_id,d.attempt,d.lease_token,p_payload_hash,
  p_status,p_model_versions,converted,p_errors);
 if (response->>'applied')::boolean then
  insert into public.garment_draft_embeddings(draft_id,user_id,model_version,embedding)
  select g.id,g.user_id,p_embedding_model,array(select (x#>>'{}')::real from jsonb_array_elements(e2.value) x)
  from jsonb_each(p_embeddings) e2
  join public.garment_drafts g on g.job_id=d.job_id and g.item_index=e2.key::integer;
  update public.analysis_ai_dispatches set status='completed',updated_at=now() where ai_job_id=d.ai_job_id;
 end if;
 return response||jsonb_build_object('ai_job_id',d.ai_job_id);
end $$;

-- 8. 확정한 옷에만 벡터를 연결한다. 확정 RPC가 garments를 넣을 때(트리거) 초안 벡터를 복사하고,
-- 초안이 confirmed·rejected가 되면 초안 벡터를 지운다. 제외한 초안의 벡터는 어디에도 남지 않는다.
create function public.g13_link_draft_embedding() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 insert into public.garment_embeddings(user_id,garment_id,model_version,embedding)
 select new.user_id,new.id,e.model_version,e.embedding from public.garment_draft_embeddings e
 where e.draft_id=new.source_draft_id and e.user_id=new.user_id
 on conflict(garment_id) do nothing;
 return new;
end $$;
create trigger g13_garment_embedding_link after insert on public.garments
 for each row execute function public.g13_link_draft_embedding();

create function public.g13_drop_draft_embedding() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 delete from public.garment_draft_embeddings where draft_id=new.id;
 return new;
end $$;
create trigger g13_draft_embedding_drop after update of status on public.garment_drafts
 for each row when (new.status in ('confirmed','rejected') and old.status is distinct from new.status)
 execute function public.g13_drop_draft_embedding();

revoke all on function public.g13_analysis_job_json(public.analysis_jobs),
 public.begin_analysis_ai_dispatch(uuid,integer),public.finish_analysis_ai_dispatch(uuid,boolean,text),
 public.expire_analysis_ai_dispatch(uuid),public.get_analysis_ai_dispatch(uuid),
 public.apply_analysis_ai_result(uuid,text,text,jsonb,jsonb,jsonb,text,jsonb),
 public.g13_link_draft_embedding(),public.g13_drop_draft_embedding() from public,anon,authenticated;
grant execute on function public.begin_analysis_ai_dispatch(uuid,integer),public.finish_analysis_ai_dispatch(uuid,boolean,text),
 public.expire_analysis_ai_dispatch(uuid),public.get_analysis_ai_dispatch(uuid),
 public.apply_analysis_ai_result(uuid,text,text,jsonb,jsonb,jsonb,text,jsonb) to service_role;
