-- 등록을 확정한 계정의 옷 중 특징값이 없는 옷만 조회한다.
create function public.list_my_missing_siglip(p_actor_id uuid,p_ids uuid[])
returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(t),'[]'::jsonb) from (
  select g.id, a.id asset_id, a.object_key, a.content_type, a.byte_size, o.id object_id, o.updated_at
  from public.garments g
  join public.garment_assets a on a.user_id=g.user_id and a.id=g.asset_id
  join storage.objects o on o.bucket_id=a.bucket_id and o.name=a.object_key
   and (o.owner_id is null or o.owner_id=g.user_id::text)
  where g.user_id=p_actor_id and g.id=any(p_ids) and g.deleted_at is null and a.kind='cutout' and a.bucket_id='closet-private'
   and a.deleted_at is null and a.verified_at is not null
   and not exists(select 1 from public.garment_embeddings e where e.garment_id=g.id)
  order by g.id limit 6
 ) t
$$;

create or replace function public.follow_inputs(p_actor_id uuid,p_post_id uuid)
returns jsonb language sql stable security definer set search_path='' as $$
 with src as (
  select i.id item_id,i.category,i.pattern,e.embedding
  from public.feed_posts p join public.feed_post_items i on i.post_id=p.id and i.user_id=p.user_id
  left join public.garments g on g.id=i.garment_id and g.user_id=p.user_id and g.deleted_at is null
  left join public.garment_embeddings e on e.garment_id=g.id and e.user_id=g.user_id
   and e.model_version='marqo-fashion-siglip' and cardinality(e.embedding)=768 and exists(select from unnest(e.embedding) n where n<>0)
  where p.id=p_post_id and p.deleted_at is null and p.visibility='public'
 ), closet as (
  select g.id item_id,g.category,g.pattern,e.embedding,g.version, a.id asset_id, o.id object_id, o.updated_at
  from public.garments g
  join public.garment_assets a on a.id=g.asset_id and a.user_id=g.user_id and a.kind='cutout'
  join storage.objects o on o.bucket_id=a.bucket_id and o.name=a.object_key
   and (o.owner_id is null or o.owner_id=g.user_id::text)
  left join public.garment_embeddings e on e.garment_id=g.id and e.user_id=g.user_id
   and e.model_version='marqo-fashion-siglip' and cardinality(e.embedding)=768 and exists(select from unnest(e.embedding) n where n<>0)
  where g.user_id=p_actor_id and g.deleted_at is null and a.deleted_at is null and a.verified_at is not null
   and g.category in(select category from src)
  limit 201
 ), payload as (
  select jsonb_build_object('post_items',(select jsonb_agg(src order by item_id) from src),
   'wardrobe',(select jsonb_agg(closet order by item_id) from closet)) body
  where (select count(*) between 1 and 10 and count(embedding)>0 from src)
    and (select count(*) between 1 and 200 and count(embedding)>0 from closet)
 )
 select coalesce((select body||jsonb_build_object('revision',md5(body::text)) from payload),'{}'::jsonb)
$$;

-- 같은 키는 사용자 함수에서 원래 결과 또는 키 충돌로 처리한다.
create function public.prepare_follow(p_actor_id uuid,p_post_id uuid,p_idempotency_key text)
returns jsonb language sql stable security definer set search_path='' as $$
 select case when exists(select from public.idempotency_keys where user_id=p_actor_id
  and scope='mimic_create' and key=p_idempotency_key and expires_at>now())
 then '{}'::jsonb else public.follow_inputs(p_actor_id,p_post_id) end
$$;

revoke all on function public.prepare_follow(uuid,uuid,text),public.list_my_missing_siglip(uuid,uuid[]) from public,anon,authenticated;
grant execute on function public.prepare_follow(uuid,uuid,text),public.list_my_missing_siglip(uuid,uuid[]) to service_role;

-- 사용자 토큰에서 확인한 계정만 서버가 전달한다. 기존 함수와 같은 잠금 및 재시도 키를 쓴다.
-- 동일한 키에 저장된 결과가 있으면 변경하지 않는다. 조회와 오류 처리는 기존 사용자 RPC가 맡는다.
create or replace function public.store_follow_result(p_actor_id uuid,p_post_id uuid,p_idempotency_key text,
 p_revision text,p_matches jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare job uuid; matched integer; total integer; normalized jsonb; ctx jsonb; pair record; mixed boolean:=false;
begin
 if p_actor_id is null or p_post_id is null or p_revision is null or p_idempotency_key is null
  or p_idempotency_key!~'^[A-Za-z0-9._:-]{8,128}$' then raise exception 'invalid_follow'; end if;
 perform pg_advisory_xact_lock(hashtextextended('mimic:'||p_actor_id::text,0));
 if exists(select from public.idempotency_keys where user_id=p_actor_id and scope='mimic_create'
  and key=p_idempotency_key and expires_at>now()) then return '{"stored":false}'; end if;
 perform 1 from public.feed_posts where id=p_post_id and visibility='public' and deleted_at is null for share;
 if not found then return '{"stored":false}'; end if;
 ctx:=public.follow_inputs(p_actor_id,p_post_id);
 if p_revision is distinct from (ctx->>'revision') then return '{"stored":false}'; end if;
 total:=jsonb_array_length(ctx->'post_items');
 if jsonb_typeof(p_matches) is distinct from 'array' or jsonb_array_length(p_matches)<>total
 then return '{"stored":false}'; end if;

 -- 입력에 포함된 같은 종류의 옷이어야 한다. 출처와 후보를 각각 한 번씩만 배정한다.
 select jsonb_agg(jsonb_build_object('source_item_key','item:'||s.id::text,
   'garment_id',m.garment_id,'similarity',m.similarity,'reason',
    case when m.garment_id is null then '일치하는 옷이 없습니다.' else '이미지와 무늬를 비교했습니다.' end)
   order by s.position),count(m.garment_id)
 into normalized,matched
 from jsonb_to_recordset(p_matches) m(post_item_id uuid,garment_id uuid,similarity numeric)
 join public.feed_post_items s on s.post_id=p_post_id and s.id=m.post_item_id
 join jsonb_to_recordset(ctx->'post_items') origin(item_id uuid,embedding jsonb) on origin.item_id=s.id
 left join jsonb_to_recordset(ctx->'wardrobe') c(item_id uuid,category text,embedding jsonb)
  on c.item_id=m.garment_id and c.category=s.category
 where (m.garment_id is null and m.similarity is null)
    or (c.embedding is not null and origin.embedding is not null and m.similarity between 0 and 1)
 having count(*)=total and count(distinct m.post_item_id)=total
    and count(m.garment_id)=count(distinct m.garment_id);
 if normalized is null then return '{"stored":false}'; end if;

 -- 특징값이 없어 비교하지 못한 항목만 보충한다. AI가 선택한 옷과 매칭률 0인 결과를 보호한다.
 for pair in
  select x.ord::integer-1 idx,g.id,
   public.g10_mimic_rule_score(i.color_hex,i.pattern,i.aesthetic_scores,g.color_hex,g.pattern,
    coalesce((select jsonb_object_agg(s.aesthetic_id::text,s.score) from public.garment_aesthetic_scores s
     where s.garment_id=g.id and s.user_id=p_actor_id),'{}'::jsonb)) score
  from jsonb_array_elements(normalized) with ordinality x(entry,ord)
  join public.feed_post_items i on i.post_id=p_post_id and x.entry->>'source_item_key'='item:'||i.id::text
  join jsonb_to_recordset(ctx->'post_items') src(item_id uuid,embedding jsonb) on src.item_id=i.id
  join jsonb_to_recordset(ctx->'wardrobe') c(item_id uuid,category text) on c.category=i.category
  join public.garments g on g.id=c.item_id and g.user_id=p_actor_id
  where x.entry->>'garment_id' is null and (src.embedding is null or not exists(
   select from jsonb_to_recordset(ctx->'wardrobe') w(category text,embedding jsonb)
   where w.category=i.category and w.embedding is not null))
  order by score desc,idx,g.id
 loop
  continue when pair.score is null or pair.score<0.2 or normalized->pair.idx->>'garment_id' is not null
   or exists(select from jsonb_array_elements(normalized) v where v->>'garment_id'=pair.id::text);
  normalized:=jsonb_set(normalized,array[pair.idx::text],(normalized->pair.idx)||jsonb_build_object(
   'garment_id',pair.id,'similarity',pair.score,'reason','색과 무늬, 추구미를 비교했습니다.'));
  matched:=matched+1;
  mixed:=true;
 end loop;

 insert into public.mimic_requests(user_id,post_id,status,absolute_deadline,completed_at,retention_expires_at,model_version,result)
 values(p_actor_id,p_post_id,case when matched=0 then 'no_match' else 'succeeded' end,
  now()+interval '2 hours',now(),now()+interval '7 days',case when mixed then 'ai-follow-siglip-mixed-v1' else 'ai-follow-siglip-v1' end,
  jsonb_build_object('matches',normalized,'coverage',matched::numeric/total)) returning id into job;
 insert into public.mimic_source_items(job_id,position,source_item_key,post_item_id,category)
 select job,i.position,'item:'||i.id::text,i.id,i.category from public.feed_post_items i where i.post_id=p_post_id;
 insert into public.mimic_candidate_items(job_id,garment_id,asset_id,garment_version,bucket_id,object_key,
  storage_object_id,storage_updated_at,asset_verified_at)
 select job,g.id,a.id,g.version,a.bucket_id,a.object_key,o.id,o.updated_at,a.verified_at
 from jsonb_to_recordset(ctx->'wardrobe') c(item_id uuid,version integer,asset_id uuid,object_id uuid,updated_at timestamptz)
 join public.garments g on g.id=c.item_id and g.user_id=p_actor_id and g.version=c.version and g.deleted_at is null
 join public.garment_assets a on a.id=g.asset_id and a.id=c.asset_id and a.user_id=p_actor_id and a.kind='cutout'
 join storage.objects o on o.id=c.object_id and o.updated_at=c.updated_at and o.bucket_id=a.bucket_id and o.name=a.object_key
 where a.verified_at is not null and a.deleted_at is null and (o.owner_id is null or o.owner_id=p_actor_id::text)
 order by g.id for share of g,a,o;
 if (select count(*) from public.mimic_candidate_items where job_id=job)<>jsonb_array_length(ctx->'wardrobe')
 then raise exception 'stale_follow_inputs'; end if;
 delete from public.idempotency_keys where user_id=p_actor_id and scope='mimic_create' and key=p_idempotency_key and expires_at<=now();
 insert into public.idempotency_keys(user_id,scope,key,request_hash,response_body,response_status)
 values(p_actor_id,'mimic_create',p_idempotency_key,md5(p_post_id::text),jsonb_build_object('job_id',job),202);
 return '{"stored":true}';
end $$;

-- 저장 재시도는 기존 코디를 반환한다. 새 저장은 현재 조회할 수 있는 결과와 대조한다.
create or replace function public.create_my_saved_outfit(
 p_title text,p_note text,p_garment_ids uuid[],p_source_recommendation_id uuid,p_idempotency_key text,p_folder_ids uuid[] default '{}',p_source_mimic_job_id uuid default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare owner_id uuid:=auth.uid(); stored public.idempotency_keys; result public.saved_outfits;
 request_fingerprint text; response jsonb; gid uuid; pos integer; fid uuid; source_post uuid;
begin
 if owner_id is null then raise exception 'authentication_required' using errcode='42501'; end if;
 if p_title is null or length(btrim(p_title)) not between 1 and 100 or length(p_note)>1000
 or p_idempotency_key is null or length(p_idempotency_key) not between 8 and 128 or p_idempotency_key!~'^[A-Za-z0-9._:-]+$'
 then raise exception 'invalid_saved_outfit' using errcode='22023'; end if;
 if p_folder_ids is null or cardinality(p_folder_ids)>10 or array_position(p_folder_ids,null) is not null
  or cardinality(p_folder_ids)<>(select count(distinct x) from unnest(p_folder_ids) x)
  or num_nonnulls(p_source_recommendation_id,p_source_mimic_job_id)>1
 then raise exception 'invalid_saved_outfit' using errcode='22023'; end if;
 if p_garment_ids is null or cardinality(p_garment_ids) not between 1 and 10
  or cardinality(p_garment_ids)<>(select count(distinct x) from unnest(p_garment_ids) x)
 then raise exception 'invalid_garment_ids' using errcode='22023'; end if;
 perform id from public.profiles where id=owner_id for update;
 request_fingerprint:=md5(case when cardinality(p_folder_ids)=0 and p_source_mimic_job_id is null then '' else jsonb_build_array(p_folder_ids,p_source_mimic_job_id)::text||':' end||p_title||':'||coalesce(p_note,'<null>')||':'||array_to_string(p_garment_ids,',')||':'||coalesce(p_source_recommendation_id::text,'<null>'));
 insert into public.idempotency_keys(user_id,scope,key,request_hash) values(owner_id,'saved_outfit_create',p_idempotency_key,request_fingerprint) on conflict do nothing;
 select * into stored from public.idempotency_keys where user_id=owner_id and scope='saved_outfit_create' and key=p_idempotency_key for update;
 if stored.expires_at<=now() then
  delete from public.idempotency_keys where user_id=owner_id and scope='saved_outfit_create' and key=p_idempotency_key;
  insert into public.idempotency_keys(user_id,scope,key,request_hash) values(owner_id,'saved_outfit_create',p_idempotency_key,request_fingerprint) returning * into stored;
 end if;
 if stored.request_hash<>request_fingerprint then raise exception 'idempotency_conflict' using errcode='P0001'; end if;
 if stored.response_body is not null then
  if not exists(select from public.saved_outfits where id=(stored.response_body->>'saved_outfit_id')::uuid and user_id=owner_id)
  then raise exception 'saved_outfit_not_found' using errcode='P0002'; end if;
  return jsonb_build_object('saved_outfit_id',stored.response_body->>'saved_outfit_id','replayed',true); end if;
 perform public.g6_build_snapshot(owner_id,p_garment_ids);
 perform public.g6_assert_source(owner_id,null,p_source_recommendation_id,p_garment_ids);
 if p_source_mimic_job_id is not null then
  select p.id into source_post from public.mimic_requests j join public.feed_posts p on p.id=j.post_id
  where j.id=p_source_mimic_job_id and j.user_id=owner_id and j.status='succeeded' and j.retention_expires_at>now()
   and p.visibility='public' and p.deleted_at is null for share of j,p;
  if not found then raise exception 'invalid_mimic_source' using errcode='22023'; end if;
  -- 조회와 같은 조건으로 사진이 바뀌거나 삭제된 옷을 제외한다. 순서는 비교하지 않는다.
  if (select array_agg(x.garment_id order by x.garment_id)
      from jsonb_to_recordset(public.get_my_mimic_job(p_source_mimic_job_id)->'matches') x(garment_id uuid)
      where x.garment_id is not null)
     is distinct from (select array_agg(g order by g) from unnest(p_garment_ids) g)
  then raise exception 'invalid_mimic_source' using errcode='22023'; end if;
 end if;
 insert into public.saved_outfits(user_id,title,note,source_recommendation_id,source_mimic_job_id,source_post_id,source_kind)
 values(owner_id,p_title,p_note,p_source_recommendation_id,p_source_mimic_job_id,source_post,case when p_source_mimic_job_id is not null then 'mimic' when p_source_recommendation_id is not null then 'recommendation' else 'manual' end) returning * into result;
 pos:=0; foreach gid in array p_garment_ids loop
  insert into public.saved_outfit_items(user_id,saved_outfit_id,garment_id,position) values(owner_id,result.id,gid,pos); pos:=pos+1;
 end loop;
 foreach fid in array p_folder_ids loop
  perform public.write_my_folder('add',fid,null,jsonb_build_object('saved_outfit_id',result.id),null);
 end loop;
 response:=jsonb_build_object('saved_outfit_id',result.id);
 update public.idempotency_keys set response_body=response,response_status=201 where user_id=owner_id and scope='saved_outfit_create' and key=p_idempotency_key;
 return response||jsonb_build_object('replayed',false);
end $$;
