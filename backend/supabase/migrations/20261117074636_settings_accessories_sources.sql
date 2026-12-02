-- R7 settings, accessory subcategories, mimic provenance and catalog rename.
create table public.profile_links (
 user_id uuid not null references public.profiles(id) on delete cascade,
 service text not null check(service in ('instagram','blog','youtube')), url text not null,
 updated_at timestamptz not null default now(), primary key(user_id,service)
);
create table public.notification_settings (
 user_id uuid primary key references public.profiles(id) on delete cascade,
 outfit_reminder_enabled boolean not null default false,
 outfit_reminder_time time not null default '08:30', version integer not null default 1, updated_at timestamptz not null default now(),
 check(extract(second from outfit_reminder_time)=0 and extract(minute from outfit_reminder_time)::integer%15=0)
);
alter table public.profile_links enable row level security;
alter table public.notification_settings enable row level security;
revoke all on public.profile_links,public.notification_settings from public,anon,authenticated;
grant all on public.profile_links,public.notification_settings to service_role;
grant select on public.profile_links,public.notification_settings to authenticated;
create policy owner_read on public.profile_links for select to authenticated using(user_id=(select auth.uid()));
create policy owner_read on public.notification_settings for select to authenticated using(user_id=(select auth.uid()));
create function public.my_notification_settings(p_enabled boolean default null,p_time text default null,p_version integer default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare owner_id uuid:=auth.uid(); n public.notification_settings;
begin
 if owner_id is null then raise exception 'authentication_required' using errcode='42501'; end if;
 if num_nonnulls(p_enabled,p_time,p_version) not in (0,3) then raise exception 'invalid_settings' using errcode='22023'; end if;
 if p_version is not null then
  if p_version<1 or p_time!~'^([01][0-9]|2[0-3]):(00|15|30|45)$' then raise exception 'invalid_settings' using errcode='22023'; end if;
  perform id from public.profiles where id=owner_id for update;
  if not found then raise exception 'profile_not_found' using errcode='P0002'; end if;
  select * into n from public.notification_settings where user_id=owner_id;
  if coalesce(n.version,1)<>p_version then raise exception 'version_conflict' using errcode='P0001'; end if;
  insert into public.notification_settings(user_id,outfit_reminder_enabled,outfit_reminder_time,version)
   values(owner_id,p_enabled,p_time::time,p_version+1) on conflict(user_id) do update set
   outfit_reminder_enabled=excluded.outfit_reminder_enabled,outfit_reminder_time=excluded.outfit_reminder_time,version=excluded.version,updated_at=now();
 end if;
 select * into n from public.notification_settings where user_id=owner_id;
 return jsonb_build_object('outfit_reminder',jsonb_build_object('enabled',coalesce(n.outfit_reminder_enabled,false),
  'time',coalesce(to_char(n.outfit_reminder_time,'HH24:MI'),'08:30')),'version',coalesce(n.version,1));
end $$;
revoke all on function public.my_notification_settings(boolean,text,integer) from public,anon,authenticated;
grant execute on function public.my_notification_settings(boolean,text,integer) to authenticated;

alter table public.saved_outfits add column source_mimic_job_id uuid references public.mimic_requests(id) on delete set null,
 add column source_post_id uuid references public.feed_posts(id) on delete set null,
 add column source_kind text not null default 'manual' check(source_kind in ('manual','recommendation','mimic'));
update public.saved_outfits set source_kind='recommendation' where source_recommendation_id is not null;
grant select(source_mimic_job_id,source_post_id,source_kind) on public.saved_outfits to authenticated;
create index saved_mimic_source on public.saved_outfits(source_mimic_job_id) where source_mimic_job_id is not null;
create index saved_post_source on public.saved_outfits(source_post_id) where source_post_id is not null;

drop function public.update_my_profile_settings(boolean,text,boolean,text,boolean,uuid,boolean,boolean,boolean);

create function public.update_my_profile_settings(
 p_set_display_name boolean,p_display_name text,p_set_timezone boolean,p_timezone text,
 p_set_avatar boolean,p_avatar_upload_id uuid,p_accept_ai_notice boolean,
 p_set_training_consent boolean,p_training_consent boolean,p_sns_links jsonb default null
) returns void language plpgsql security definer set search_path='' as $$
declare owner_id uuid:=auth.uid(); link record; value text;
begin
 if owner_id is null then raise exception 'authentication_required' using errcode='42501'; end if;
 if p_set_display_name is null or p_set_timezone is null or p_set_avatar is null
 or p_accept_ai_notice is null or p_set_training_consent is null
 or (p_sns_links is null and not(p_set_display_name or p_set_timezone or p_set_avatar or p_accept_ai_notice or p_set_training_consent))
 then raise exception 'empty_profile_patch' using errcode='22023'; end if;
 if p_set_training_consent and p_training_consent is null then raise exception 'invalid_consent' using errcode='22023'; end if;
 perform id from public.profiles where id=owner_id for update;
 if not found then raise exception 'profile_not_found' using errcode='P0002'; end if;
 if p_set_display_name or p_set_timezone or p_set_avatar then
  perform public.update_my_profile_with_avatar(p_set_display_name,p_display_name,p_set_timezone,p_timezone,p_set_avatar,p_avatar_upload_id);
 end if;
 if p_accept_ai_notice then
  update public.profiles set ai_notice_accepted_at=coalesce(ai_notice_accepted_at,now()) where id=owner_id;
 end if;
 if p_set_training_consent then
  update public.profiles set training_consent=p_training_consent,
   training_consent_updated_at=case when training_consent is distinct from p_training_consent then now() else training_consent_updated_at end
  where id=owner_id;
 end if;
 if p_sns_links is not null then
  if jsonb_typeof(p_sns_links)<>'object' or exists(select 1 from jsonb_object_keys(p_sns_links) k where k not in ('instagram','blog','youtube'))
  then raise exception 'invalid_sns_links' using errcode='22023'; end if;
  for link in select * from jsonb_each(p_sns_links) loop
   if link.value='null'::jsonb then delete from public.profile_links where user_id=owner_id and service=link.key; continue; end if;
   value:=link.value#>>'{}';
   if jsonb_typeof(link.value)<>'string' or length(value)>300 or value!~*'^https://[^/?#@[:space:]\\]+([/?#]|$)' or value~'[[:space:]\\]'
    or (link.key='instagram' and value!~*'^https://(www\.)?instagram\.com([/?#]|$)')
    or (link.key='youtube' and value!~*'^https://((www\.|m\.)?youtube\.com|youtu\.be)([/?#]|$)')
   then raise exception 'invalid_sns_links' using errcode='22023'; end if;
   insert into public.profile_links(user_id,service,url) values(owner_id,link.key,value)
    on conflict(user_id,service) do update set url=excluded.url,updated_at=now();
  end loop;
 end if;
end $$;

revoke all on function public.update_my_profile_settings(boolean,text,boolean,text,boolean,uuid,boolean,boolean,boolean,jsonb) from public,anon,authenticated;
grant execute on function public.update_my_profile_settings(boolean,text,boolean,text,boolean,uuid,boolean,boolean,boolean,jsonb) to authenticated;

drop function public.create_my_saved_outfit(text,text,uuid[],uuid,text);

create function public.create_my_saved_outfit(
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
 perform id from public.profiles where id=owner_id for update;
 perform public.g6_build_snapshot(owner_id,p_garment_ids);
 perform public.g6_assert_source(owner_id,null,p_source_recommendation_id,p_garment_ids);
 request_fingerprint:=md5(case when cardinality(p_folder_ids)=0 and p_source_mimic_job_id is null then '' else jsonb_build_array(p_folder_ids,p_source_mimic_job_id)::text||':' end||p_title||':'||coalesce(p_note,'<null>')||':'||array_to_string(p_garment_ids,',')||':'||coalesce(p_source_recommendation_id::text,'<null>'));
 insert into public.idempotency_keys(user_id,scope,key,request_hash) values(owner_id,'saved_outfit_create',p_idempotency_key,request_fingerprint) on conflict do nothing;
 select * into stored from public.idempotency_keys where user_id=owner_id and scope='saved_outfit_create' and key=p_idempotency_key for update;
 if stored.expires_at<=now() then
  delete from public.idempotency_keys where user_id=owner_id and scope='saved_outfit_create' and key=p_idempotency_key;
  insert into public.idempotency_keys(user_id,scope,key,request_hash) values(owner_id,'saved_outfit_create',p_idempotency_key,request_fingerprint) returning * into stored;
 end if;
 if stored.request_hash<>request_fingerprint then raise exception 'idempotency_conflict' using errcode='P0001'; end if;
 if stored.response_body is not null then return jsonb_build_object('saved_outfit_id',stored.response_body->>'saved_outfit_id','replayed',true); end if;
 if p_source_mimic_job_id is not null then
  select post_id into source_post from public.mimic_requests where id=p_source_mimic_job_id and user_id=owner_id and status='succeeded' for share;
  if not found then raise exception 'invalid_mimic_source' using errcode='22023'; end if;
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

revoke all on function public.create_my_saved_outfit(text,text,uuid[],uuid,text,uuid[],uuid) from public,anon,authenticated;
grant execute on function public.create_my_saved_outfit(text,text,uuid[],uuid,text,uuid[],uuid) to authenticated;

create function public.r7_saved_source_guard() returns trigger language plpgsql set search_path='' as $$
begin
 if new.source_recommendation_id is not null then
  if new.source_mimic_job_id is not null or new.source_kind='mimic' then raise exception 'invalid_saved_outfit' using errcode='22023'; end if;
  new.source_kind:='recommendation';
 elsif new.source_kind='recommendation' then new.source_kind:='manual'; end if;
 return new;
end $$;
create trigger saved_source_guard before insert or update on public.saved_outfits for each row execute function public.r7_saved_source_guard();
revoke all on function public.r7_saved_source_guard() from public,anon,authenticated;


create or replace function public.purge_account_data(p_user_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare existed boolean; enqueued integer;
begin
 if p_user_id is null then raise exception 'invalid_user_id' using errcode='22023'; end if;
 perform pg_advisory_xact_lock(hashtextextended('account_purge:'||p_user_id::text,0));
 perform id from public.profiles where id=p_user_id for update;
 existed:=found;
 insert into public.storage_cleanup_queue(bucket_id,object_key,reason)
 select s.bucket_id,s.object_key,'account_deletion' from (
  select a.bucket_id,a.object_key from public.garment_assets a where a.user_id=p_user_id
  union select m.bucket_id,m.object_key from public.feed_media m where m.user_id=p_user_id
  union select u.bucket_id,u.object_key from public.media_uploads u where u.user_id=p_user_id
  -- Objects uploaded without a surviving DB row (abandoned uploads) share the owner prefix.
  union select o.bucket_id,o.name from storage.objects o
   where o.bucket_id in ('closet-private','feed-private','profile-media','ootd-private')
   and split_part(o.name,'/',1)=p_user_id::text
 ) s on conflict(bucket_id,object_key) do nothing;
 get diagnostics enqueued=row_count;
 -- Explicit child-first order: ON DELETE NO ACTION references (e.g. outfit_items -> garments,
 -- feed_posts -> ootd_entries) are checked per cascaded statement, so one profile delete is not enough.
 update public.profiles set avatar_object_key=null where id=p_user_id;
 delete from public.feed_posts where user_id=p_user_id;   -- media, links, others' likes/mimic jobs cascade
 delete from public.post_likes where user_id=p_user_id;
 delete from public.mimic_requests where user_id=p_user_id;
 delete from public.ootd_entries where user_id=p_user_id;
 delete from public.saved_outfits where user_id=p_user_id;
 delete from public.recommendation_requests where user_id=p_user_id;
 delete from public.garments where user_id=p_user_id;     -- aesthetic scores, embeddings cascade
 delete from public.garment_drafts where user_id=p_user_id;
 delete from public.analysis_jobs where user_id=p_user_id;
 delete from public.garment_assets where user_id=p_user_id;
 delete from public.garment_batches where user_id=p_user_id;
 delete from public.outfit_folders where user_id=p_user_id;
 delete from public.media_uploads where user_id=p_user_id;
 delete from public.profiles where id=p_user_id;           -- preferences, idempotency keys and the rest cascade
 return jsonb_build_object('user_id',p_user_id,'profile_deleted',existed,'storage_objects_enqueued',enqueued);
end $$;

create function public.r7_accessory_guard() returns trigger language plpgsql set search_path='' as $$
declare category text; sub text; effective jsonb;
begin
 if tg_table_name='garments' then category:=new.category; sub:=new.attributes->>'subcategory';
 else effective:=new.raw_prediction||new.user_overrides; category:=effective->>'category'; sub:=effective->>'subcategory'; end if;
 if category='accessory' and sub is not null and sub not in ('hat','muffler','socks','gloves','eyewear','belt','jewelry') then
  if tg_table_name='garment_drafts' and tg_op='INSERT' then
   new.user_overrides:=new.user_overrides||jsonb_build_object('subcategory',null);
  else raise exception 'invalid_garment_subcategory' using errcode='22023'; end if;
 end if;
 return new;
end $$;
update public.garments set attributes=jsonb_set(attributes,'{subcategory}','null'::jsonb) where category='accessory'
 and attributes->>'subcategory' not in ('hat','muffler','socks','gloves','eyewear','belt','jewelry');
update public.garment_drafts set user_overrides=user_overrides||jsonb_build_object('subcategory',null)
 where (raw_prediction||user_overrides)->>'category'='accessory'
 and (raw_prediction||user_overrides)->>'subcategory' not in ('hat','muffler','socks','gloves','eyewear','belt','jewelry');
create trigger accessory_guard before insert or update on public.garments for each row execute function public.r7_accessory_guard();
create trigger accessory_guard before insert or update on public.garment_drafts for each row execute function public.r7_accessory_guard();
revoke all on function public.r7_accessory_guard() from public,anon,authenticated;
create index garment_accessory_page on public.garments(user_id,(attributes->>'subcategory'),created_at desc,id desc) where category='accessory' and deleted_at is null;
-- Scores reference aesthetic UUIDs, so the id and definition remain unchanged.
update public.aesthetics set code='vintage_layered',label='빈티지 레이어드' where code='grunge';

