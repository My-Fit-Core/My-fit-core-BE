alter table public.feed_media
 add column width integer,
 add column height integer,
 add constraint feed_media_dimensions check (
   (width is null and height is null) or
   (width is not null and height is not null and width > 0 and height > 0)
 );

drop function public.complete_my_feed_media(uuid,uuid,text,text,uuid,timestamptz);
create function public.complete_my_feed_media(
 p_post_id uuid,p_media_id uuid,p_idempotency_key text,p_outcome text,
 p_storage_id uuid,p_storage_updated_at timestamptz, p_width integer default null, p_height integer default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare owner_id uuid:=auth.uid(); stored public.idempotency_keys; current_post public.feed_posts;
 media public.feed_media; object_record storage.objects; request_fingerprint text; response jsonb;
begin
 if owner_id is null then raise exception 'authentication_required' using errcode='42501'; end if;
 if p_post_id is null or p_media_id is null or p_outcome not in ('valid','invalid')
 or p_storage_id is null or p_storage_updated_at is null
 or p_idempotency_key is null or length(p_idempotency_key) not between 8 and 128
 or p_idempotency_key!~'^[A-Za-z0-9._:-]+$'
 then raise exception 'invalid_feed_media_completion' using errcode='22023'; end if;
 request_fingerprint:=md5(p_post_id::text||':'||p_media_id::text);
 insert into public.idempotency_keys(user_id,scope,key,request_hash)
 values(owner_id,'feed_media_complete',p_idempotency_key,request_fingerprint) on conflict do nothing;
 select * into stored from public.idempotency_keys
  where user_id=owner_id and scope='feed_media_complete' and key=p_idempotency_key for update;
 if stored.expires_at<=now() then
  delete from public.idempotency_keys where user_id=owner_id and scope='feed_media_complete' and key=p_idempotency_key;
  insert into public.idempotency_keys(user_id,scope,key,request_hash)
  values(owner_id,'feed_media_complete',p_idempotency_key,request_fingerprint) returning * into stored;
 end if;
 if stored.request_hash<>request_fingerprint then raise exception 'idempotency_conflict' using errcode='P0001'; end if;
 if stored.response_body is not null then return stored.response_body||jsonb_build_object('replayed',true); end if;
 select * into current_post from public.feed_posts
  where id=p_post_id and user_id=owner_id and deleted_at is null for update;
 if not found then raise exception 'feed_post_not_found' using errcode='P0002'; end if;
 if current_post.visibility<>'private' then raise exception 'invalid_feed_state' using errcode='P0001'; end if;
 select * into media from public.feed_media
  where id=p_media_id and post_id=current_post.id and user_id=owner_id for update;
 if not found then raise exception 'feed_media_not_found' using errcode='P0002'; end if;
 if media.verified_at is not null and media.deleted_at is null then
  response:=jsonb_build_object('post_id',current_post.id,'media_id',media.id,'invalid',false);
  update public.idempotency_keys set response_body=response,response_status=200
   where user_id=owner_id and scope='feed_media_complete' and key=p_idempotency_key;
  return response||jsonb_build_object('replayed',false);
 end if;
 if media.deleted_at is not null then raise exception 'invalid_feed_media_state' using errcode='P0001'; end if;
 select * into object_record from storage.objects where id=p_storage_id and bucket_id=media.bucket_id
  and name=media.object_key and updated_at=p_storage_updated_at for update;
 if not found then raise exception 'upload_not_found' using errcode='P0001'; end if;
 if p_outcome='invalid' or object_record.owner_id::text<>owner_id::text
 or coalesce(object_record.metadata->>'mimetype','')<>media.content_type
 or coalesce(object_record.metadata->>'size','')!~'^[0-9]+$'
 or (object_record.metadata->>'size')::bigint<>media.byte_size then
  update public.feed_media set deleted_at=now() where id=media.id;
  response:=jsonb_build_object('post_id',current_post.id,'media_id',media.id,'invalid',true);
  update public.idempotency_keys set response_body=response,response_status=422
   where user_id=owner_id and scope='feed_media_complete' and key=p_idempotency_key;
  return response||jsonb_build_object('replayed',false);
 end if;
 update public.feed_media set verified_at=now(), width=p_width, height=p_height where id=media.id;
 response:=jsonb_build_object('post_id',current_post.id,'media_id',media.id,'invalid',false);
 update public.idempotency_keys set response_body=response,response_status=200
  where user_id=owner_id and scope='feed_media_complete' and key=p_idempotency_key;
 return response||jsonb_build_object('replayed',false);
end $$;
revoke all on function public.complete_my_feed_media(uuid,uuid,text,text,uuid,timestamptz,integer,integer) from public,anon,authenticated;
grant execute on function public.complete_my_feed_media(uuid,uuid,text,text,uuid,timestamptz,integer,integer) to authenticated;

create or replace function public.project_feed_posts(p_actor_id uuid,p_post_ids uuid[])
returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
 if p_actor_id is null or not exists(select 1 from public.profiles where id=p_actor_id)
 or p_post_ids is null or cardinality(p_post_ids) not between 1 and 100
 or cardinality(p_post_ids)<>(select count(distinct x) from unnest(p_post_ids) x)
 then raise exception 'invalid_feed_projection' using errcode='22023'; end if;
 select coalesce(jsonb_agg(jsonb_build_object(
  'id',p.id,'author',jsonb_build_object('id',p.user_id,'display_name',pr.display_name),
  'caption',p.caption,'aesthetic_id',p.aesthetic_id,'weather_code',p.weather_code,'weather_tag',p.weather_tag,
  'temperature_c',p.temperature_c,'visibility',p.visibility,'created_at',p.created_at,
  'saved_by_me',exists(select 1 from public.feed_post_saves s where s.post_id=p.id and s.user_id=p_actor_id),
  'liked_by_me',exists(select 1 from public.post_likes mine where mine.post_id=p.id and mine.user_id=p_actor_id),
  'like_count',(select count(*) from public.post_likes likes where likes.post_id=p.id),
  'media',coalesce((select jsonb_agg(jsonb_build_object('bucket_id',m.bucket_id,'object_key',m.object_key,'position',m.position,'width',m.width,'height',m.height) order by m.position)
   from public.feed_media m where m.post_id=p.id and m.user_id=p.user_id and m.verified_at is not null and m.deleted_at is null),'[]'::jsonb),
  'linked_items',coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'position',i.position,'category',i.category) order by i.position)
   from public.feed_post_items i where i.post_id=p.id and i.user_id=p.user_id),'[]'::jsonb)
 ) order by u.ord),'[]'::jsonb) into result
 from unnest(p_post_ids) with ordinality u(id,ord)
 join public.feed_posts p on p.id=u.id and p.deleted_at is null and (p.visibility='public' or p.user_id=p_actor_id)
 join public.profiles pr on pr.id=p.user_id;
 return result;
end $$;
