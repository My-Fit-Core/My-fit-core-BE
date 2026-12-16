-- 직접 등록한 한 벌의 종류를 분석 작업에 보관한다. 같은 작업을 재시도할 때도 이 값을 쓴다.
alter table public.analysis_jobs add column requested_category text
 check (requested_category in ('top','bottom','dress','outerwear','hat','bag','shoes','accessory'));

-- 자동 분석은 기존 2인자 함수를 유지한다. 직접 등록은 종류까지 멱등성 키와 함께 검사한다.
create or replace function public.create_my_analysis_job(p_batch_id uuid,p_idempotency_key text,p_category text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare owner_id uuid:=auth.uid(); b public.garment_batches; stored public.idempotency_keys;
 request_fingerprint text; j public.analysis_jobs; response jsonb;
begin
 if owner_id is null then raise exception 'authentication_required' using errcode='42501'; end if;
 if p_batch_id is null then raise exception 'invalid_batch_id' using errcode='22023'; end if;
 if p_idempotency_key is null or length(p_idempotency_key) not between 8 and 128
 or p_idempotency_key !~ '^[A-Za-z0-9._:-]+$' then raise exception 'invalid_idempotency_key' using errcode='22023'; end if;
 perform public.g10b_require_ai_notice(owner_id);
 if p_category is null or p_category not in ('top','bottom','dress','outerwear','hat','bag','shoes','accessory')
 then raise exception 'invalid_category' using errcode='22023'; end if;
 request_fingerprint:=md5(p_batch_id::text||':'||p_category);
 insert into public.idempotency_keys(user_id,scope,key,request_hash)
 values(owner_id,'analysis_job_create',p_idempotency_key,request_fingerprint) on conflict do nothing;
 select * into stored from public.idempotency_keys where user_id=owner_id and scope='analysis_job_create' and key=p_idempotency_key for update;
 if stored.expires_at<=now() then
  delete from public.idempotency_keys where user_id=owner_id and scope='analysis_job_create' and key=p_idempotency_key;
  insert into public.idempotency_keys(user_id,scope,key,request_hash)
  values(owner_id,'analysis_job_create',p_idempotency_key,request_fingerprint) returning * into stored;
 end if;
 if stored.request_hash<>request_fingerprint then raise exception 'idempotency_conflict' using errcode='P0001'; end if;
 if stored.response_body is not null then return stored.response_body; end if;
 select * into b from public.garment_batches where id=p_batch_id and user_id=owner_id for update;
 if not found then raise exception 'batch_not_found' using errcode='P0002'; end if;
 if b.status<>'uploaded' then raise exception 'batch_not_uploaded' using errcode='P0001'; end if;
 if not exists(select 1 from public.garment_assets where user_id=owner_id and batch_id=b.id and kind='source' and verified_at is not null and deleted_at is null)
 then raise exception 'source_asset_not_ready' using errcode='P0001'; end if;
 if exists(select 1 from public.analysis_jobs where batch_id=b.id) then raise exception 'analysis_job_exists' using errcode='P0001'; end if;
 insert into public.analysis_jobs(user_id,batch_id,requested_category) values(owner_id,b.id,p_category) returning * into j;
 update public.garment_batches set status='processing' where id=b.id;
 response:=jsonb_build_object('id',j.id,'batch_id',j.batch_id,'status',j.status,'attempt',j.attempt,'max_attempts',j.max_attempts,
  'progress',j.progress,'stage',j.stage,'error_code',j.error_code,'created_at',j.created_at,'updated_at',j.updated_at,'completed_at',j.completed_at);
 update public.idempotency_keys set response_body=response,response_status=202
 where user_id=owner_id and scope='analysis_job_create' and key=p_idempotency_key;
 return response;
end $$;
revoke all on function public.create_my_analysis_job(uuid,text,text) from public,anon,authenticated;
grant execute on function public.create_my_analysis_job(uuid,text,text) to authenticated;

create or replace function public.begin_analysis_ai_dispatch(p_job_id uuid,p_lease_seconds integer)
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
  'category',j.requested_category,'source_object_key',source_key,'items',d.items);
end $$;

-- 기존 저장 함수가 이번 요청을 새로 저장한 경우만 같은 트랜잭션에서 보정 매칭률을 붙인다.
create function public.store_follow_result(p_actor_id uuid,p_post_id uuid,p_idempotency_key text,
 p_revision text,p_matches jsonb,p_ai_rate numeric)
returns jsonb language plpgsql security definer set search_path='' as $$
declare saved jsonb;
begin
 if p_ai_rate is null or not (p_ai_rate between 0 and 100) then
  raise exception 'invalid_ai_rate' using errcode='22023';
 end if;
 saved:=public.store_follow_result(p_actor_id,p_post_id,p_idempotency_key,p_revision,p_matches);
 if saved->>'stored'='true' then
  update public.mimic_requests j set result=j.result||jsonb_build_object('ai_rate',p_ai_rate)
   from public.idempotency_keys k
   where k.user_id=p_actor_id and k.scope='mimic_create' and k.key=p_idempotency_key
    and j.id=(k.response_body->>'job_id')::uuid and j.user_id=p_actor_id and j.post_id=p_post_id
    and j.model_version='ai-follow-siglip-v1';
 end if;
 return saved;
end $$;
revoke all on function public.store_follow_result(uuid,uuid,text,text,jsonb,numeric) from public,anon,authenticated;
grant execute on function public.store_follow_result(uuid,uuid,text,text,jsonb,numeric) to service_role;

-- 옷이 삭제되거나 교체되어 원래 계산한 결과와 달라지면 당시의 매칭률은 내보내지 않는다.
create or replace function public.get_my_mimic_job(p_job_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_owner_id uuid:=auth.uid(); j public.mimic_requests; safe_matches jsonb:='[]'::jsonb;
 safe_status text; safe_coverage numeric; safe_error jsonb; valid_count integer:=0; source_count integer:=0;
 score_sum numeric:=0; match_count integer:=0; overall_grade text;
begin
 if v_owner_id is null then raise exception 'authentication_required' using errcode='42501'; end if;
 if p_job_id is null then raise exception 'invalid_job_id' using errcode='22023'; end if;
 update public.mimic_requests set status='failed',error_code='DEADLINE_EXCEEDED',completed_at=now(),
  retention_expires_at=now()+interval '7 days',lease_token=null,lease_expires_at=null
 where id=p_job_id and user_id=v_owner_id and status in ('queued','running') and absolute_deadline<=now();
 select * into j from public.mimic_requests where id=p_job_id and user_id=v_owner_id;
 if not found or (j.retention_expires_at is not null and j.retention_expires_at<=now())
 then raise exception 'mimic_job_not_found' using errcode='P0002'; end if;
 if not exists(select 1 from public.feed_posts p where p.id=j.post_id and p.visibility='public' and p.deleted_at is null)
 then raise exception 'mimic_job_not_found' using errcode='P0002'; end if;
 select count(*) into source_count from public.mimic_source_items where job_id=j.id;
 if j.status in ('succeeded','no_match') then
  -- A matched garment the viewer has since deleted (or whose cutout changed) is withheld.
  select coalesce(jsonb_agg(jsonb_build_object(
   'source_item_key',x.value->>'source_item_key',
   'post_item_id',src.post_item_id,'category',src.category,
   'garment_id',case when available then x.value->'garment_id' else 'null'::jsonb end,
   'grade',case when available then to_jsonb(public.g10_mimic_grade((x.value->>'similarity')::numeric)) else 'null'::jsonb end,
   'reason',case when (x.value->>'garment_id') is null then x.value->'reason'
    when available then x.value->'reason' else to_jsonb('현재 사용할 수 없는 옷입니다.'::text) end
  ) order by x.ord),'[]'::jsonb),count(*) filter(where available),
  coalesce(sum(case when available then (x.value->>'similarity')::numeric else 0 end),0),count(*)
  into safe_matches,valid_count,score_sum,match_count
  from jsonb_array_elements(coalesce(j.result->'matches','[]'::jsonb)) with ordinality x(value,ord)
  left join public.mimic_source_items src on src.job_id=j.id and src.source_item_key=x.value->>'source_item_key'
  cross join lateral (
   select (x.value->>'garment_id') is not null and exists(
    select 1 from public.mimic_candidate_items c
    join public.garments g on g.id=c.garment_id and g.user_id=j.user_id and g.asset_id=c.asset_id and g.deleted_at is null
    join public.garment_assets a on a.id=c.asset_id and a.user_id=j.user_id and a.kind='cutout'
     and a.verified_at is not null and a.deleted_at is null and a.object_key=c.object_key
    join storage.objects o on o.bucket_id=c.bucket_id and o.name=c.object_key
     and o.id=c.storage_object_id and o.updated_at=c.storage_updated_at
    where c.job_id=j.id and c.garment_id=(x.value->>'garment_id')::uuid
   ) as available
  ) availability;
 end if;
 safe_status:=j.status;
 if j.status='succeeded' and valid_count=0 then safe_status:='no_match'; end if;
 if safe_status in ('succeeded','no_match') then
  safe_coverage:=case when source_count=0 then 0 else valid_count::numeric/source_count end;
 end if;
 -- Overall grade: mean score over every source item (unmatched = 0), succeeded only.
 if safe_status='succeeded' and match_count>0 then overall_grade:=public.g10_mimic_grade(score_sum/match_count); end if;
 if j.status='failed' then
  safe_error:=jsonb_build_object(
   'code',case when j.error_code in ('DEADLINE_EXCEEDED','ATTEMPTS_EXHAUSTED','SOURCE_UNAVAILABLE','CANDIDATE_SNAPSHOT_CHANGED','MODEL_UNAVAILABLE','WORKER_TIMEOUT') then j.error_code else 'MIMIC_FAILED' end,
   'message',case when j.error_code='DEADLINE_EXCEEDED' then '따라입기 요청 시간이 만료되었습니다.'
    when j.error_code='ATTEMPTS_EXHAUSTED' then '따라입기 처리를 완료하지 못했습니다.'
    when j.error_code='SOURCE_UNAVAILABLE' then '원본 게시물을 더 이상 사용할 수 없습니다.'
    else '따라입기 처리를 완료하지 못했습니다.' end,
   'retryable',j.error_code in ('MODEL_UNAVAILABLE','WORKER_TIMEOUT'));
 end if;
 return jsonb_build_object('id',j.id,'post_id',j.post_id,'status',safe_status,
  'matches',case when safe_status in ('succeeded','no_match') then safe_matches else '[]'::jsonb end,
  'model_version',case when safe_status in ('succeeded','no_match') then j.model_version else null end,
  'coverage',safe_coverage,'grade',overall_grade,'error',safe_error)
  || case when j.model_version='ai-follow-siglip-v1' and safe_status in ('succeeded','no_match')
      and safe_coverage=(j.result->>'coverage')::numeric and j.result ? 'ai_rate'
     then jsonb_build_object('ai_rate',j.result->'ai_rate') else '{}'::jsonb end;
end $$;
