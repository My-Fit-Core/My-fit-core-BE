-- 직접 고른 종류를 다음 분석 회차에서도 사용한다.
alter table public.garment_batches add column selected_category text
 check (selected_category in ('shoes','bag','accessory','hat'));

create function public.create_my_garment_batch(
  p_content_type text,
  p_file_size bigint,
  p_idempotency_key text,
  p_category text
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  owner_id uuid:=auth.uid();
  request_fingerprint text;
  stored public.idempotency_keys;
  batch_id uuid;
  asset_id uuid;
  object_key text;
  extension text;
  created timestamptz;
  response jsonb;
begin
  if owner_id is null then raise exception 'authentication_required' using errcode='42501'; end if;
  if p_content_type not in ('image/jpeg','image/png','image/webp') or p_content_type is null
     or p_file_size is null or p_file_size not between 1 and 20971520 then
    raise exception 'invalid_batch_create' using errcode='22023';
  end if;
  if p_idempotency_key is null or length(p_idempotency_key) not between 8 and 128
     or p_idempotency_key !~ '^[A-Za-z0-9._:-]+$' then
    raise exception 'invalid_idempotency_key' using errcode='22023';
  end if;
  if p_category is not null and p_category not in ('shoes','bag','accessory','hat') then
    raise exception 'invalid_batch_create' using errcode='22023';
  end if;
  request_fingerprint:=md5(p_content_type||':'||p_file_size::text||coalesce(':'||p_category,''));

  insert into public.idempotency_keys(user_id,scope,key,request_hash)
  values(owner_id,'garment_batch_create',p_idempotency_key,request_fingerprint)
  on conflict do nothing;
  select * into stored from public.idempotency_keys
   where user_id=owner_id and scope='garment_batch_create' and key=p_idempotency_key for update;
  if stored.expires_at<=now() then
    delete from public.idempotency_keys where user_id=owner_id and scope='garment_batch_create' and key=p_idempotency_key;
    insert into public.idempotency_keys(user_id,scope,key,request_hash)
    values(owner_id,'garment_batch_create',p_idempotency_key,request_fingerprint)
    returning * into stored;
  end if;
  if stored.request_hash<>request_fingerprint then raise exception 'idempotency_conflict' using errcode='P0001'; end if;
  if stored.response_body is not null then return stored.response_body; end if;
  if (select count(*) from public.garment_batches where user_id=owner_id and status='awaiting_upload')>=20 then
    raise exception 'too_many_open_batches' using errcode='P0001';
  end if;

  batch_id:=gen_random_uuid(); asset_id:=gen_random_uuid(); created:=now();
  extension:=case p_content_type when 'image/jpeg' then 'jpg' when 'image/png' then 'png' else 'webp' end;
  object_key:=owner_id::text||'/'||batch_id::text||'/source.'||extension;
  insert into public.garment_batches(id,user_id,status,created_at,selected_category)
   values(batch_id,owner_id,'awaiting_upload',created,p_category);
  insert into public.garment_assets(id,user_id,batch_id,kind,object_key,content_type,byte_size)
   values(asset_id,owner_id,batch_id,'source',object_key,p_content_type,p_file_size);
  response:=jsonb_build_object('batch',jsonb_build_object('id',batch_id,'status','awaiting_upload','created_at',created),'object_key',object_key);
  update public.idempotency_keys set response_body=response,response_status=201
   where user_id=owner_id and scope='garment_batch_create' and key=p_idempotency_key;
  return response;
end $$;
revoke all on function public.create_my_garment_batch(text,bigint,text,text) from public,anon,authenticated;
grant execute on function public.create_my_garment_batch(text,bigint,text,text) to authenticated;

-- 이전 호출과 멱등 키의 기존 해시를 유지한다.
create or replace function public.create_my_garment_batch(p_content_type text,p_file_size bigint,p_idempotency_key text)
returns jsonb language sql security invoker set search_path='' as $$
 select public.create_my_garment_batch(p_content_type,p_file_size,p_idempotency_key,null::text)
$$;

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
  'source_object_key',source_key,'items',d.items,
  'category',(select selected_category from public.garment_batches where id=j.batch_id and user_id=j.user_id));
end $$;
