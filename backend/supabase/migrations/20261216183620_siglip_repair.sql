-- 복구 요청만 기록한다. 사진과 특징값은 원래 저장소에 둔다.
create table public.siglip_repair_attempts (
 garment_id uuid primary key references public.garments(id) on delete cascade,
 attempted_at timestamptz not null
);
alter table public.siglip_repair_attempts enable row level security;
revoke all on public.siglip_repair_attempts from public,anon,authenticated;
grant select,insert,update on public.siglip_repair_attempts to service_role;

-- 서버가 인증한 사용자와 게시물의 조합 또는 정기 작업만 허용한다.
-- 정기 작업은 한 번에 여섯 벌, 따라입기는 최대 두 벌을 처리한다.
create function public.prepare_siglip_repair(p_scheduled boolean,p_actor_id uuid,p_post_id uuid,p_idempotency_key text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare rows_to_repair jsonb;
begin
 if p_scheduled is null or
   (p_scheduled and num_nonnulls(p_actor_id,p_post_id,p_idempotency_key)<>0) or
   (not p_scheduled and (num_nonnulls(p_actor_id,p_post_id,p_idempotency_key)<>3
     or p_idempotency_key!~'^[A-Za-z0-9._:-]{8,128}$'))
 then raise exception 'invalid_repair_scope' using errcode='22023'; end if;

 if not p_scheduled and exists(select from public.idempotency_keys
  where user_id=p_actor_id and scope='mimic_create' and key=p_idempotency_key and expires_at>now())
 then return '{}'::jsonb; end if;

 with linked as materialized (
  select i.garment_id,i.category,p.user_id
  from public.feed_posts p join public.feed_post_items i on i.post_id=p.id and i.user_id=p.user_id
  where p.id=p_post_id and p.visibility='public' and p.deleted_at is null
 ), eligible as materialized (
  select g.id,a.id asset_id,a.object_key,a.content_type,a.byte_size,o.id object_id,o.updated_at
  from public.garments g
  join public.garment_assets a on a.user_id=g.user_id and a.id=g.asset_id
  join storage.objects o on o.bucket_id=a.bucket_id and o.name=a.object_key
   and (o.owner_id is null or o.owner_id=g.user_id::text)
  left join public.siglip_repair_attempts t on t.garment_id=g.id
  where g.deleted_at is null and a.kind='cutout' and a.bucket_id='closet-private'
   and a.verified_at is not null and a.deleted_at is null and a.content_type in ('image/jpeg','image/png')
   and a.byte_size between 1 and 20971520
   and not exists(select from public.garment_embeddings e where e.garment_id=g.id)
   and (t.attempted_at is null or t.attempted_at<=now()-interval '5 minutes')
   and (p_scheduled or exists(select from linked l where l.garment_id=g.id and l.user_id=g.user_id)
     or (g.user_id=p_actor_id and g.category in (select category from linked)))
  order by exists(select from linked l where l.garment_id=g.id) desc,t.attempted_at nulls first,g.id
  limit case when p_scheduled then 6 else 2 end
 ), claimed as (
  insert into public.siglip_repair_attempts as t(garment_id,attempted_at)
  select id,now() from eligible order by id
  on conflict(garment_id) do update set attempted_at=excluded.attempted_at
   where t.attempted_at<=now()-interval '5 minutes'
  returning garment_id
 )
 select coalesce(jsonb_agg(e),'[]'::jsonb) into rows_to_repair
 from eligible e join claimed c on c.garment_id=e.id;

 if p_scheduled or jsonb_array_length(rows_to_repair)>0 then
  return jsonb_build_object('repair',rows_to_repair);
 end if;
 -- 누락이 없으면 추가 왕복 없이 기존 비교 입력을 반환한다.
 return public.prepare_follow(p_actor_id,p_post_id,p_idempotency_key);
end $$;
revoke all on function public.prepare_siglip_repair(boolean,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.prepare_siglip_repair(boolean,uuid,uuid,text) to service_role;
