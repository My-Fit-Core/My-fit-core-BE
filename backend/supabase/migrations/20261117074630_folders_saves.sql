-- R7: folders and saves share transactional membership rules.
create table public.feed_post_saves (
 user_id uuid not null references public.profiles(id) on delete cascade,
 post_id uuid not null references public.feed_posts(id) on delete cascade,
 created_at timestamptz not null default now(), primary key(user_id,post_id)
);
create index feed_saves_page on public.feed_post_saves(user_id,created_at desc,post_id desc);
create index feed_saves_post on public.feed_post_saves(post_id);
create table public.outfit_folders (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references public.profiles(id) on delete cascade,
 name text not null check(length(btrim(name)) between 1 and 30), position integer not null check(position>=0),
 cover_upload_id uuid, cover_object_key text, version integer not null default 1,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(user_id,id),
 foreign key(user_id,cover_upload_id) references public.media_uploads(user_id,id),
 check((cover_upload_id is null)=(cover_object_key is null))
);
create unique index folder_owner_name on public.outfit_folders(user_id,lower(btrim(name)));
create table public.outfit_folder_entries (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references public.profiles(id) on delete cascade,
 folder_id uuid not null, saved_outfit_id uuid, post_id uuid references public.feed_posts(id) on delete cascade,
 added_at timestamptz not null default now(), check(num_nonnulls(saved_outfit_id,post_id)=1),
 foreign key(user_id,folder_id) references public.outfit_folders(user_id,id) on delete cascade,
 foreign key(user_id,saved_outfit_id) references public.saved_outfits(user_id,id) on delete cascade,
 foreign key(user_id,post_id) references public.feed_post_saves(user_id,post_id) on delete cascade,
 unique(folder_id,saved_outfit_id), unique(folder_id,post_id)
);
create index folder_entries_page on public.outfit_folder_entries(user_id,folder_id,added_at desc,id desc);
create index folder_entries_saved on public.outfit_folder_entries(user_id,saved_outfit_id);
create index folder_entries_post on public.outfit_folder_entries(post_id);
alter table public.feed_post_saves enable row level security;
alter table public.outfit_folders enable row level security;
alter table public.outfit_folder_entries enable row level security;
revoke all on public.feed_post_saves,public.outfit_folders,public.outfit_folder_entries from public,anon,authenticated;
grant all on public.feed_post_saves,public.outfit_folders,public.outfit_folder_entries to service_role;
grant select on public.feed_post_saves,public.outfit_folders,public.outfit_folder_entries to authenticated;
create policy owner_read on public.feed_post_saves for select to authenticated using(user_id=(select auth.uid()));
create policy owner_read on public.outfit_folders for select to authenticated using(user_id=(select auth.uid()));
create policy owner_read on public.outfit_folder_entries for select to authenticated using(user_id=(select auth.uid()));

create function public.r7_default_folders() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into public.outfit_folders(user_id,name,position) values(new.id,'데이트룩',0),(new.id,'일상',1),(new.id,'꾸안꾸',2),(new.id,'여행',3);
 return new;
end $$;
create trigger default_outfit_folders after insert on public.profiles for each row execute function public.r7_default_folders();
insert into public.outfit_folders(user_id,name,position)
 select p.id,n.name,n.position from public.profiles p cross join (values('데이트룩',0),('일상',1),('꾸안꾸',2),('여행',3)) n(name,position);

create function public.r7_deleted_post_cleanup() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.deleted_at is not null then
  delete from public.feed_post_saves where post_id=new.id;
  delete from public.post_likes where post_id=new.id;
 end if;
 return new;
end $$;
create trigger deleted_post_archives after update of deleted_at on public.feed_posts for each row execute function public.r7_deleted_post_cleanup();

-- Serialize a user's folder/save mutations, and lock the target post against deletion/privacy writes.
create function public.set_my_post_save(p_post_id uuid,p_saved boolean) returns void language plpgsql security definer set search_path='' as $$
declare owner_id uuid:=auth.uid(); p public.feed_posts;
begin
 if owner_id is null then raise exception 'authentication_required' using errcode='42501'; end if;
 if p_post_id is null or p_saved is null then raise exception 'invalid_post_id' using errcode='22023'; end if;
 perform id from public.profiles where id=owner_id for update;
 if not p_saved then delete from public.feed_post_saves where user_id=owner_id and post_id=p_post_id; return; end if;
 select * into p from public.feed_posts where id=p_post_id and deleted_at is null for share;
 if not found or (p.visibility<>'public' and p.user_id<>owner_id) then raise exception 'feed_post_not_found' using errcode='P0002'; end if;
 insert into public.feed_post_saves(user_id,post_id) values(owner_id,p_post_id) on conflict do nothing;
end $$;

create function public.write_my_folder(p_action text,p_folder_id uuid,p_entry_id uuid,p_body jsonb,p_key text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare owner_id uuid:=auth.uid(); f public.outfit_folders; e public.outfit_folder_entries;
 stored public.idempotency_keys; h text; nam text; cover_key text; target uuid; sid uuid; pid uuid; result jsonb;
begin
 if owner_id is null then raise exception 'authentication_required' using errcode='42501'; end if;
 if jsonb_typeof(p_body) is distinct from 'object' or p_action is null or p_action not in ('create','patch','delete','add','remove')
 then raise exception 'invalid_folder' using errcode='22023'; end if;
 perform id from public.profiles where id=owner_id for update;
 if not found then raise exception 'profile_not_found' using errcode='P0002'; end if;
 if p_action='create' then
  if p_key is null or length(p_key) not between 8 and 128 or p_key!~'^[A-Za-z0-9._:-]+$' then raise exception 'invalid_idempotency_key' using errcode='22023'; end if;
  h:=md5(p_body::text);
  insert into public.idempotency_keys(user_id,scope,key,request_hash) values(owner_id,'folder_create',p_key,h) on conflict do nothing;
  select * into stored from public.idempotency_keys where user_id=owner_id and scope='folder_create' and key=p_key for update;
  if stored.expires_at<=now() then
   delete from public.idempotency_keys where user_id=owner_id and scope='folder_create' and key=p_key;
   insert into public.idempotency_keys(user_id,scope,key,request_hash) values(owner_id,'folder_create',p_key,h) returning * into stored;
  end if;
  if stored.request_hash<>h then raise exception 'idempotency_conflict' using errcode='P0001'; end if;
  if stored.response_body is not null then return stored.response_body; end if;
  if (select count(*) from public.outfit_folders where user_id=owner_id)>=50 then raise exception 'folder_limit' using errcode='P0001'; end if;
 else
  select * into f from public.outfit_folders where id=p_folder_id and user_id=owner_id for update;
  if not found then raise exception 'folder_not_found' using errcode='P0002'; end if;
 end if;
 if p_action in ('create','patch') then
  if p_action='patch' and (not p_body?'expected_version' or (p_body->>'expected_version')::integer is distinct from f.version)
  then raise exception 'version_conflict' using errcode='P0001'; end if;
  nam:=case when p_body?'name' then btrim(p_body->>'name') else f.name end;
  if nam is null or length(nam) not between 1 and 30 then raise exception 'invalid_folder' using errcode='22023'; end if;
  if exists(select 1 from public.outfit_folders where user_id=owner_id and lower(btrim(name))=lower(nam) and id is distinct from f.id)
  then raise exception 'folder_name_taken' using errcode='P0001'; end if;
  target:=case when p_body?'cover_upload_id' then (p_body->>'cover_upload_id')::uuid else f.cover_upload_id end;
  cover_key:=case when target is null then null else public.g9_take_media_upload(owner_id,target,'folder_cover',f.cover_object_key) end;
  if p_action='create' then
   insert into public.outfit_folders(user_id,name,position,cover_upload_id,cover_object_key)
   values(owner_id,nam,coalesce((select max(position)+1 from public.outfit_folders where user_id=owner_id),0),target,cover_key) returning * into f;
  else
   if p_body?'position' and ((p_body->>'position') is null or (p_body->>'position')::integer<0) then raise exception 'invalid_folder' using errcode='22023'; end if;
   update public.outfit_folders set name=nam,position=case when p_body?'position' then (p_body->>'position')::integer else position end,
    cover_upload_id=target,cover_object_key=cover_key,version=version+1,updated_at=now() where id=f.id returning * into f;
  end if;
  result:=jsonb_build_object('folder_id',f.id);
  if p_action='create' then update public.idempotency_keys set response_body=result,response_status=201 where user_id=owner_id and scope='folder_create' and key=p_key; end if;
  return result;
 elsif p_action='delete' then delete from public.outfit_folders where id=f.id; return '{}'::jsonb;
 elsif p_action='remove' then delete from public.outfit_folder_entries where folder_id=f.id and id=p_entry_id; return '{}'::jsonb;
 end if;
 sid:=(p_body->>'saved_outfit_id')::uuid; pid:=(p_body->>'post_id')::uuid;
 if num_nonnulls(sid,pid)<>1 then raise exception 'invalid_folder' using errcode='22023'; end if;
 if sid is not null then
  perform id from public.saved_outfits where id=sid and user_id=owner_id for share;
  if not found then raise exception 'saved_outfit_not_found' using errcode='P0002'; end if;
 else perform public.set_my_post_save(pid,true); end if;
 select * into e from public.outfit_folder_entries where folder_id=f.id and (saved_outfit_id=sid or post_id=pid);
 if found then return jsonb_build_object('entry_id',e.id,'created',false); end if;
 insert into public.outfit_folder_entries(user_id,folder_id,saved_outfit_id,post_id) values(owner_id,f.id,sid,pid) returning * into e;
 return jsonb_build_object('entry_id',e.id,'created',true);
end $$;

-- Return archive references only. No caption/image can leak from a private post.
create function public.get_my_post_states(p_post_ids uuid[]) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare owner_id uuid:=auth.uid(); result jsonb;
begin
 if owner_id is null then raise exception 'authentication_required' using errcode='42501'; end if;
 if p_post_ids is null or cardinality(p_post_ids)>100 then raise exception 'invalid_post_id' using errcode='22023'; end if;
 select coalesce(jsonb_agg(jsonb_build_object('post_id',p.id,'status',case when p.visibility='public' or p.user_id=owner_id then 'available' else 'private' end)),'[]'::jsonb)
 into result from public.feed_posts p where p.id=any(p_post_ids) and p.deleted_at is null and
 (exists(select 1 from public.feed_post_saves s where s.user_id=owner_id and s.post_id=p.id)
 or exists(select 1 from public.post_likes l where l.user_id=owner_id and l.post_id=p.id));
 return result;
end $$;

create function public.get_my_archive(p_kind text,p_at timestamptz,p_id uuid,p_limit integer) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb; owner_id uuid:=auth.uid();
begin
 if owner_id is null then raise exception 'authentication_required' using errcode='42501'; end if;
 if p_kind is null or p_kind not in ('saves','likes') or p_limit is null or p_limit not between 1 and 101 or num_nonnulls(p_at,p_id)=1
 then raise exception 'invalid_archive' using errcode='22023'; end if;
 select coalesce(jsonb_agg(to_jsonb(r) order by r.created_at desc,r.post_id desc),'[]'::jsonb) into result from (
  select s.post_id,s.created_at from (
   select post_id,created_at from public.feed_post_saves where user_id=owner_id and p_kind='saves'
   union all select post_id,created_at from public.post_likes where user_id=owner_id and p_kind='likes'
  ) s join public.feed_posts p on p.id=s.post_id and p.deleted_at is null
  where p_at is null or (s.created_at,s.post_id)<(p_at,p_id) order by s.created_at desc,s.post_id desc limit p_limit
 ) r;
 return result;
end $$;

-- Cover selection stays within the caller's folder. Public post images are signed only after BFF visibility fencing.
create function public.get_my_folder_cover(p_folder_id uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare owner_id uuid:=auth.uid(); f public.outfit_folders; e record; key text;
begin
 if owner_id is null then raise exception 'authentication_required' using errcode='42501'; end if;
 select * into f from public.outfit_folders where id=p_folder_id and user_id=owner_id;
 if not found then raise exception 'folder_not_found' using errcode='P0002'; end if;
 if f.cover_object_key is not null then return jsonb_build_object('bucket','profile-media','key',f.cover_object_key,'source','upload'); end if;
 for e in select * from public.outfit_folder_entries where folder_id=f.id order by added_at desc,id desc loop
  if e.post_id is not null then
   if exists(select 1 from public.feed_posts p join public.feed_media m on m.post_id=p.id where p.id=e.post_id and p.deleted_at is null
    and (p.visibility='public' or p.user_id=owner_id) and m.verified_at is not null and m.deleted_at is null)
   then return jsonb_build_object('post_id',e.post_id,'source','auto'); end if;
  else
   select a.object_key into key from public.saved_outfit_items i join public.garments g on g.id=i.garment_id and g.user_id=owner_id and g.deleted_at is null
    join public.garment_assets a on a.id=g.asset_id and a.user_id=owner_id and a.kind='cutout' and a.deleted_at is null and a.verified_at is not null
    where i.saved_outfit_id=e.saved_outfit_id order by i.position limit 1;
   if key is not null then return jsonb_build_object('bucket','closet-private','key',key,'source','auto'); end if;
  end if;
 end loop;
 return null;
end $$;

revoke all on function public.r7_default_folders(),public.r7_deleted_post_cleanup(),public.set_my_post_save(uuid,boolean),
 public.write_my_folder(text,uuid,uuid,jsonb,text),public.get_my_post_states(uuid[]),public.get_my_archive(text,timestamptz,uuid,integer),public.get_my_folder_cover(uuid) from public,anon,authenticated;
grant execute on function public.set_my_post_save(uuid,boolean),public.write_my_folder(text,uuid,uuid,jsonb,text),
 public.get_my_post_states(uuid[]),public.get_my_archive(text,timestamptz,uuid,integer),public.get_my_folder_cover(uuid) to authenticated;

do $$ declare c record; begin
 for c in select conname from pg_constraint where conrelid='public.media_uploads'::regclass and contype='c' and pg_get_constraintdef(oid) like '%avatar%' loop
  execute format('alter table public.media_uploads drop constraint %I',c.conname);
 end loop;
end $$;
alter table public.media_uploads add constraint media_purpose_v5 check(purpose in ('avatar','ootd_photo','folder_cover')),
 add constraint media_bucket_purpose_v5 check((purpose in ('avatar','folder_cover') and bucket_id='profile-media') or (purpose='ootd_photo' and bucket_id='ootd-private'));
create or replace function public.create_my_media_upload(
 p_purpose text,p_content_type text,p_file_size bigint,p_idempotency_key text
) returns jsonb language plpgsql security definer set search_path='' as $$
declare owner_id uuid:=auth.uid(); stored public.idempotency_keys; request_fingerprint text;
 upload_id uuid; extension text; response jsonb;
begin
 if owner_id is null then raise exception 'authentication_required' using errcode='42501'; end if;
 if p_purpose is null or p_purpose not in ('avatar','ootd_photo','folder_cover')
 or p_content_type is null or p_content_type not in ('image/jpeg','image/png','image/webp')
 or p_file_size is null or p_file_size not between 1 and 20971520
 or p_idempotency_key is null or length(p_idempotency_key) not between 8 and 128
 or p_idempotency_key!~'^[A-Za-z0-9._:-]+$'
 then raise exception 'invalid_media_upload' using errcode='22023'; end if;
 perform id from public.profiles where id=owner_id for update;
 if not found then raise exception 'profile_not_found' using errcode='P0002'; end if;
 request_fingerprint:=md5(p_purpose||':'||p_content_type||':'||p_file_size::text);
 insert into public.idempotency_keys(user_id,scope,key,request_hash)
 values(owner_id,'media_upload_create',p_idempotency_key,request_fingerprint) on conflict do nothing;
 select * into stored from public.idempotency_keys
  where user_id=owner_id and scope='media_upload_create' and key=p_idempotency_key for update;
 if stored.expires_at<=now() then
  delete from public.idempotency_keys where user_id=owner_id and scope='media_upload_create' and key=p_idempotency_key;
  insert into public.idempotency_keys(user_id,scope,key,request_hash)
  values(owner_id,'media_upload_create',p_idempotency_key,request_fingerprint) returning * into stored;
 end if;
 if stored.request_hash<>request_fingerprint then raise exception 'idempotency_conflict' using errcode='P0001'; end if;
 if stored.response_body is not null then
  return jsonb_build_object('upload_id',stored.response_body->>'upload_id','replayed',true);
 end if;
 if (select count(*) from public.media_uploads where user_id=owner_id and verified_at is null and deleted_at is null
  and created_at>now()-interval '24 hours')>=10
 then raise exception 'too_many_open_uploads' using errcode='P0001'; end if;
 upload_id:=gen_random_uuid();
 extension:=case p_content_type when 'image/jpeg' then 'jpg' when 'image/png' then 'png' else 'webp' end;
 insert into public.media_uploads(id,user_id,purpose,bucket_id,object_key,content_type,byte_size)
 values(upload_id,owner_id,p_purpose,case when p_purpose in ('avatar','folder_cover') then 'profile-media' else 'ootd-private' end,
  owner_id::text||'/'||p_purpose||'/'||upload_id::text||'.'||extension,p_content_type,p_file_size);
 response:=jsonb_build_object('upload_id',upload_id);
 update public.idempotency_keys set response_body=response,response_status=201
  where user_id=owner_id and scope='media_upload_create' and key=p_idempotency_key;
 return response||jsonb_build_object('replayed',false);
end $$;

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
  'media',coalesce((select jsonb_agg(jsonb_build_object('bucket_id',m.bucket_id,'object_key',m.object_key,'position',m.position) order by m.position)
   from public.feed_media m where m.post_id=p.id and m.user_id=p.user_id and m.verified_at is not null and m.deleted_at is null),'[]'::jsonb),
  'linked_items',coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'position',i.position,'category',i.category) order by i.position)
   from public.feed_post_items i where i.post_id=p.id and i.user_id=p.user_id),'[]'::jsonb)
 ) order by u.ord),'[]'::jsonb) into result
 from unnest(p_post_ids) with ordinality u(id,ord)
 join public.feed_posts p on p.id=u.id and p.deleted_at is null and (p.visibility='public' or p.user_id=p_actor_id)
 join public.profiles pr on pr.id=p.user_id;
 return result;
end $$;

create function public.get_my_folder_count(p_folder_id uuid) returns integer language sql stable security invoker set search_path='' as $$
 select count(*)::integer from public.outfit_folder_entries where user_id=auth.uid() and folder_id=p_folder_id
$$;
revoke all on function public.get_my_folder_count(uuid) from public,anon,authenticated;
grant execute on function public.get_my_folder_count(uuid) to authenticated;
