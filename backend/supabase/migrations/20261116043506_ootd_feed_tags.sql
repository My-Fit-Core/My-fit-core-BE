-- OOTD / feed tags: local contract agreed 2026-11-16. No private image copying.
alter table public.ootd_entries add column weather_tag text check (weather_tag in ('hot','rain','cloudy','clear','cold','humid','snow')),
 add column aesthetic_id uuid references public.aesthetics(id);
alter table public.feed_posts add column weather_tag text check (weather_tag in ('hot','rain','cloudy','clear','cold','humid','snow'));
update public.feed_posts set weather_tag=weather_code where weather_code in ('clear','cloudy','rain','snow');
grant select(weather_tag,aesthetic_id) on public.ootd_entries to authenticated;
grant select(weather_tag) on public.feed_posts to authenticated;
create index feed_weather_tag_page on public.feed_posts(weather_tag,created_at desc,id desc) where visibility='public' and deleted_at is null;


drop function public.create_my_ootd_with_photo(date,uuid[],uuid,uuid,text,text,integer,uuid,text,uuid);


drop function public.update_my_ootd_with_photo(uuid,integer,boolean,date,boolean,uuid[],boolean,uuid,boolean,uuid,boolean,text,boolean,text,boolean,integer,boolean,uuid,boolean,uuid);


drop function public.create_my_ootd(date,uuid[],uuid,uuid,text,text,integer,uuid,text);


drop function public.update_my_ootd(uuid,integer,boolean,date,boolean,uuid[],boolean,uuid,boolean,uuid,boolean,text,boolean,text,boolean,integer,boolean,uuid);


create or replace function public.create_my_ootd(
 p_worn_on date,p_garment_ids uuid[],p_saved_outfit_id uuid,p_outfit_id uuid,p_wear_status text,
 p_note text,p_rating integer,p_weather_snapshot_id uuid,p_idempotency_key text,
 p_weather_tag text default null,p_aesthetic_id uuid default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare owner_id uuid:=auth.uid(); tz text; snapshot jsonb; stored public.idempotency_keys; request_fingerprint text;
 result public.ootd_entries; response jsonb; status text:=coalesce(p_wear_status,'worn');
begin
 if owner_id is null then raise exception 'authentication_required' using errcode='42501'; end if;
 if p_worn_on is null or status<>'worn' or length(p_note)>1000
 or (p_rating is not null and p_rating not between 1 and 5)
 or num_nonnulls(p_saved_outfit_id,p_outfit_id)>1
 or p_idempotency_key is null or length(p_idempotency_key) not between 8 and 128 or p_idempotency_key!~'^[A-Za-z0-9._:-]+$'
 then raise exception 'invalid_ootd' using errcode='22023'; end if;
 if p_weather_tag is not null and p_weather_tag not in ('hot','rain','cloudy','clear','cold','humid','snow')
 then raise exception 'invalid_ootd' using errcode='22023'; end if;
 if p_aesthetic_id is not null and not exists(select 1 from public.aesthetics where id=p_aesthetic_id and active)
 then raise exception 'inactive_or_unknown_aesthetic' using errcode='22023'; end if;
 select timezone into tz from public.profiles where id=owner_id;
 if p_worn_on>(now() at time zone tz)::date then raise exception 'future_worn_not_allowed' using errcode='22023'; end if;
 snapshot:=public.g6_build_snapshot(owner_id,p_garment_ids);
 perform public.g6_assert_source(owner_id,p_saved_outfit_id,p_outfit_id,p_garment_ids);
 perform public.g6_validate_weather(owner_id,p_weather_snapshot_id,p_worn_on,p_outfit_id);
 request_fingerprint:=md5(case when p_weather_tag is null and p_aesthetic_id is null then '' else jsonb_build_array(p_weather_tag,p_aesthetic_id)::text||':' end||p_worn_on::text||':'||array_to_string(p_garment_ids,',')||':'||coalesce(p_saved_outfit_id::text,'<null>')||':'||coalesce(p_outfit_id::text,'<null>')||':'||status||':'||coalesce(p_note,'<null>')||':'||coalesce(p_rating::text,'<null>')||':'||coalesce(p_weather_snapshot_id::text,'<null>'));
 insert into public.idempotency_keys(user_id,scope,key,request_hash) values(owner_id,'ootd_create',p_idempotency_key,request_fingerprint) on conflict do nothing;
 select * into stored from public.idempotency_keys where user_id=owner_id and scope='ootd_create' and key=p_idempotency_key for update;
 if stored.expires_at<=now() then delete from public.idempotency_keys where user_id=owner_id and scope='ootd_create' and key=p_idempotency_key;
  insert into public.idempotency_keys(user_id,scope,key,request_hash) values(owner_id,'ootd_create',p_idempotency_key,request_fingerprint) returning * into stored; end if;
 if stored.request_hash<>request_fingerprint then raise exception 'idempotency_conflict' using errcode='P0001'; end if;
 if stored.response_body is not null then return jsonb_build_object('ootd_id',stored.response_body->>'ootd_id','replayed',true); end if;
 insert into public.ootd_entries(user_id,outfit_id,saved_outfit_id,worn_on,wear_status,visibility,item_snapshot,weather_snapshot_id,note,rating,version,weather_tag,aesthetic_id)
 values(owner_id,p_outfit_id,p_saved_outfit_id,p_worn_on,'worn','private',snapshot,p_weather_snapshot_id,p_note,p_rating,1,p_weather_tag,p_aesthetic_id) returning * into result;
 response:=jsonb_build_object('ootd_id',result.id);
 update public.idempotency_keys set response_body=response,response_status=201 where user_id=owner_id and scope='ootd_create' and key=p_idempotency_key;
 return response||jsonb_build_object('replayed',false);
end $$;


revoke all on function public.create_my_ootd(date,uuid[],uuid,uuid,text,text,integer,uuid,text,text,uuid) from public,anon,authenticated;
grant execute on function public.create_my_ootd(date,uuid[],uuid,uuid,text,text,integer,uuid,text,text,uuid) to authenticated;


create or replace function public.update_my_ootd(
 p_ootd_id uuid,p_expected_version integer,p_has_worn_on boolean,p_worn_on date,
 p_has_garment_ids boolean,p_garment_ids uuid[],p_has_saved_outfit_id boolean,p_saved_outfit_id uuid,
 p_has_outfit_id boolean,p_outfit_id uuid,p_has_wear_status boolean,p_wear_status text,
 p_has_note boolean,p_note text,p_has_rating boolean,p_rating integer,
 p_has_weather_snapshot_id boolean,p_weather_snapshot_id uuid,
 p_has_weather_tag boolean default false,p_weather_tag text default null,p_has_aesthetic_id boolean default false,p_aesthetic_id uuid default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare owner_id uuid:=auth.uid(); current_row public.ootd_entries; final_date date; final_saved uuid; final_outfit uuid;
 final_status text; final_note text; final_rating integer; final_weather uuid; final_snapshot jsonb; final_ids uuid[]; tz text;
begin
 if owner_id is null then raise exception 'authentication_required' using errcode='42501'; end if;
 if p_ootd_id is null or p_expected_version is null or p_expected_version<1
 or p_has_worn_on is null or p_has_garment_ids is null or p_has_saved_outfit_id is null or p_has_outfit_id is null
 or p_has_wear_status is null or p_has_note is null or p_has_rating is null or p_has_weather_snapshot_id is null
 or p_has_weather_tag is null or p_has_aesthetic_id is null
 or not(p_has_weather_tag or p_has_aesthetic_id or p_has_worn_on or p_has_garment_ids or p_has_saved_outfit_id or p_has_outfit_id or p_has_wear_status or p_has_note or p_has_rating or p_has_weather_snapshot_id)
 then raise exception 'invalid_ootd_patch' using errcode='22023'; end if;
 if p_weather_tag is not null and p_weather_tag not in ('hot','rain','cloudy','clear','cold','humid','snow')
 then raise exception 'invalid_ootd' using errcode='22023'; end if;
 if p_aesthetic_id is not null and not exists(select 1 from public.aesthetics where id=p_aesthetic_id and active)
 then raise exception 'inactive_or_unknown_aesthetic' using errcode='22023'; end if;
 select * into current_row from public.ootd_entries where id=p_ootd_id and user_id=owner_id for update;
 if not found then raise exception 'ootd_not_found' using errcode='P0002'; end if;
 if current_row.version<>p_expected_version then raise exception 'version_conflict' using errcode='P0001'; end if;
 if exists(select 1 from public.idempotency_keys where user_id=owner_id and scope='recommendation_accept'
  and response_body->>'ootd_id'=current_row.id::text)
 then raise exception 'accepted_ootd_immutable' using errcode='P0001'; end if;
 final_date:=case when p_has_worn_on then p_worn_on else current_row.worn_on end;
 final_saved:=case when p_has_saved_outfit_id then p_saved_outfit_id else current_row.saved_outfit_id end;
 final_outfit:=case when p_has_outfit_id then p_outfit_id else current_row.outfit_id end;
 final_status:=case when p_has_wear_status then p_wear_status else current_row.wear_status end;
 final_note:=case when p_has_note then p_note else current_row.note end;
 final_rating:=case when p_has_rating then p_rating else current_row.rating end;
 final_weather:=case when p_has_weather_snapshot_id then p_weather_snapshot_id else current_row.weather_snapshot_id end;
 if final_date is null or (p_has_wear_status and p_wear_status is distinct from 'worn') or length(final_note)>1000
 or (final_rating is not null and final_rating not between 1 and 5) or (final_status='planned' and final_rating is not null)
 or num_nonnulls(final_saved,final_outfit)>1 then raise exception 'invalid_ootd' using errcode='22023'; end if;
 select timezone into tz from public.profiles where id=owner_id;
 if final_status='worn' and final_date>(now() at time zone tz)::date then raise exception 'future_worn_not_allowed' using errcode='22023'; end if;
 if p_has_garment_ids then final_snapshot:=public.g6_build_snapshot(owner_id,p_garment_ids); final_ids:=p_garment_ids;
 else final_snapshot:=current_row.item_snapshot;
  select array_agg((x->>'garment_id')::uuid order by ord) into final_ids from jsonb_array_elements(current_row.item_snapshot) with ordinality a(x,ord);
 end if;
 perform public.g6_assert_source(owner_id,final_saved,final_outfit,final_ids);
 perform public.g6_validate_weather(owner_id,final_weather,final_date,final_outfit);
 update public.ootd_entries set worn_on=final_date,saved_outfit_id=final_saved,outfit_id=final_outfit,
  wear_status=final_status,note=final_note,rating=final_rating,weather_snapshot_id=final_weather,
  item_snapshot=final_snapshot,weather_tag=case when p_has_weather_tag then p_weather_tag else weather_tag end,
  aesthetic_id=case when p_has_aesthetic_id then p_aesthetic_id else aesthetic_id end,version=version+1 where id=current_row.id;
 return jsonb_build_object('ootd_id',current_row.id,'version',current_row.version+1);
end $$;


revoke all on function public.update_my_ootd(uuid,integer,boolean,date,boolean,uuid[],boolean,uuid,boolean,uuid,boolean,text,boolean,text,boolean,integer,boolean,uuid,boolean,text,boolean,uuid) from public,anon,authenticated;
grant execute on function public.update_my_ootd(uuid,integer,boolean,date,boolean,uuid[],boolean,uuid,boolean,uuid,boolean,text,boolean,text,boolean,integer,boolean,uuid,boolean,text,boolean,uuid) to authenticated;


create function public.create_my_ootd_with_photo(
 p_worn_on date,p_garment_ids uuid[],p_saved_outfit_id uuid,p_outfit_id uuid,p_wear_status text,
 p_note text,p_rating integer,p_weather_snapshot_id uuid,p_idempotency_key text,p_photo_upload_id uuid,
 p_weather_tag text default null,p_aesthetic_id uuid default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare owner_id uuid:=auth.uid(); result jsonb;
begin
 if owner_id is null then raise exception 'authentication_required' using errcode='42501'; end if;
 result:=public.create_my_ootd(p_worn_on,p_garment_ids,p_saved_outfit_id,p_outfit_id,p_wear_status,
  p_note,p_rating,p_weather_snapshot_id,p_idempotency_key,p_weather_tag,p_aesthetic_id);
 if p_photo_upload_id is not null and (result->>'replayed')::boolean is false then
  update public.ootd_entries set photo_object_key=public.g9_take_media_upload(owner_id,p_photo_upload_id,'ootd_photo',null)
  where id=(result->>'ootd_id')::uuid and user_id=owner_id;
 end if;
 return result;
end $$;


revoke all on function public.create_my_ootd_with_photo(date,uuid[],uuid,uuid,text,text,integer,uuid,text,uuid,text,uuid) from public,anon,authenticated;
grant execute on function public.create_my_ootd_with_photo(date,uuid[],uuid,uuid,text,text,integer,uuid,text,uuid,text,uuid) to authenticated;


create function public.update_my_ootd_with_photo(
 p_ootd_id uuid,p_expected_version integer,p_has_worn_on boolean,p_worn_on date,
 p_has_garment_ids boolean,p_garment_ids uuid[],p_has_saved_outfit_id boolean,p_saved_outfit_id uuid,
 p_has_outfit_id boolean,p_outfit_id uuid,p_has_wear_status boolean,p_wear_status text,
 p_has_note boolean,p_note text,p_has_rating boolean,p_rating integer,
 p_has_weather_snapshot_id boolean,p_weather_snapshot_id uuid,
 p_has_photo_upload_id boolean,p_photo_upload_id uuid,
 p_has_weather_tag boolean default false,p_weather_tag text default null,p_has_aesthetic_id boolean default false,p_aesthetic_id uuid default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare owner_id uuid:=auth.uid(); result jsonb; current_row public.ootd_entries;
begin
 if owner_id is null then raise exception 'authentication_required' using errcode='42501'; end if;
 if p_has_photo_upload_id is null or p_has_weather_tag is null or p_has_aesthetic_id is null then raise exception 'invalid_ootd_patch' using errcode='22023'; end if;
 if p_has_weather_tag or p_has_aesthetic_id or not p_has_photo_upload_id or coalesce(p_has_worn_on or p_has_garment_ids or p_has_saved_outfit_id or p_has_outfit_id
  or p_has_wear_status or p_has_note or p_has_rating or p_has_weather_snapshot_id,true) then
  result:=public.update_my_ootd(p_ootd_id,p_expected_version,p_has_worn_on,p_worn_on,p_has_garment_ids,p_garment_ids,
   p_has_saved_outfit_id,p_saved_outfit_id,p_has_outfit_id,p_outfit_id,p_has_wear_status,p_wear_status,
   p_has_note,p_note,p_has_rating,p_rating,p_has_weather_snapshot_id,p_weather_snapshot_id,
   p_has_weather_tag,p_weather_tag,p_has_aesthetic_id,p_aesthetic_id);
 else
  if p_ootd_id is null or p_expected_version is null or p_expected_version<1
  then raise exception 'invalid_ootd_patch' using errcode='22023'; end if;
  select * into current_row from public.ootd_entries where id=p_ootd_id and user_id=owner_id for update;
  if not found then raise exception 'ootd_not_found' using errcode='P0002'; end if;
  if current_row.version<>p_expected_version then raise exception 'version_conflict' using errcode='P0001'; end if;
  if exists(select 1 from public.idempotency_keys where user_id=owner_id and scope='recommendation_accept'
   and response_body->>'ootd_id'=current_row.id::text)
  then raise exception 'accepted_ootd_immutable' using errcode='P0001'; end if;
  update public.ootd_entries set version=version+1 where id=current_row.id;
  result:=jsonb_build_object('ootd_id',current_row.id,'version',current_row.version+1);
 end if;
 if p_has_photo_upload_id then
  select * into current_row from public.ootd_entries where id=p_ootd_id and user_id=owner_id for update;
  update public.ootd_entries set photo_object_key=case when p_photo_upload_id is null then null
   else public.g9_take_media_upload(owner_id,p_photo_upload_id,'ootd_photo',current_row.photo_object_key) end
  where id=current_row.id;
 end if;
 return result;
end $$;


revoke all on function public.update_my_ootd_with_photo(uuid,integer,boolean,date,boolean,uuid[],boolean,uuid,boolean,uuid,boolean,text,boolean,text,boolean,integer,boolean,uuid,boolean,uuid,boolean,text,boolean,uuid) from public,anon,authenticated;
grant execute on function public.update_my_ootd_with_photo(uuid,integer,boolean,date,boolean,uuid[],boolean,uuid,boolean,uuid,boolean,text,boolean,text,boolean,integer,boolean,uuid,boolean,uuid,boolean,text,boolean,uuid) to authenticated;


create or replace function public.get_my_ootd_calendar(p_from date,p_to date)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare owner_id uuid:=auth.uid(); result jsonb;
begin
 if owner_id is null then raise exception 'authentication_required' using errcode='42501'; end if;
 if p_from is null or p_to is null or p_from>p_to or p_to-p_from>61 then raise exception 'invalid_calendar_range' using errcode='22023'; end if;
 with ranked as (
  select o.worn_on,o.id,o.photo_object_key,o.weather_snapshot_id,o.weather_tag,o.aesthetic_id,
   count(*) over(partition by o.worn_on) as n,
   row_number() over(partition by o.worn_on order by (o.photo_object_key is not null) desc,o.created_at desc,o.id desc) as rn
  from public.ootd_entries o where o.user_id=owner_id and o.worn_on between p_from and p_to
 )
 select coalesce(jsonb_agg(jsonb_build_object('date',worn_on,'count',n,'representative_ootd_id',id,
  'has_photo',photo_object_key is not null,'weather_snapshot_id',weather_snapshot_id,'weather_tag',weather_tag,'aesthetic_id',aesthetic_id) order by worn_on desc),'[]'::jsonb)
 into result from ranked where rn=1;
 return result;
end $$;

drop function public.create_my_feed_post(uuid,text,uuid,text,numeric,text,uuid[]);


create function public.create_my_feed_post(
 p_source_ootd_id uuid,p_caption text,p_aesthetic_id uuid,p_weather_code text,
 p_temperature_c numeric,p_idempotency_key text,p_garment_ids uuid[],
 p_has_weather_tag boolean default false,p_weather_tag text default null,p_has_aesthetic_id boolean default true
) returns jsonb language plpgsql security definer set search_path='' as $$
declare owner_id uuid:=auth.uid(); stored public.idempotency_keys; result public.feed_posts;
 request_fingerprint text; response jsonb; normalized_weather text:=coalesce(p_weather_code,'unknown');
 link_ids uuid[]; source_row public.ootd_entries; final_aesthetic uuid; final_tag text;
begin
 if owner_id is null then raise exception 'authentication_required' using errcode='42501'; end if;
 if p_caption is null or length(p_caption)>2000 or p_has_aesthetic_id is null or p_has_weather_tag is null or (p_has_aesthetic_id and p_aesthetic_id is null)
 or normalized_weather not in ('clear','cloudy','rain','snow','wind','unknown')
 or (p_temperature_c is not null and p_temperature_c not between -90 and 60)
 or p_idempotency_key is null or length(p_idempotency_key) not between 8 and 128
 or p_idempotency_key!~'^[A-Za-z0-9._:-]+$'
 then raise exception 'invalid_feed_post' using errcode='22023'; end if;
 -- Explicit links: 1..10 distinct IDs. Omitted links are allowed only when importing an OOTD.
 if (p_garment_ids is null and p_source_ootd_id is null) or (p_garment_ids is not null and (
  cardinality(p_garment_ids) not between 1 and 10 or array_position(p_garment_ids,null) is not null
  or cardinality(p_garment_ids)<>(select count(distinct x) from unnest(p_garment_ids) x)))
 then raise exception 'invalid_garment_ids' using errcode='22023'; end if;
 request_fingerprint:=case when not p_has_weather_tag and p_has_aesthetic_id then
 md5(coalesce(p_source_ootd_id::text,'<null>')||':'||p_caption||':'||p_aesthetic_id::text||':'||normalized_weather||':'||coalesce(p_temperature_c::text,'<null>')||':'||coalesce(array_to_string(p_garment_ids,','),'<ootd>'))
 else md5(jsonb_build_array(p_source_ootd_id,p_caption,p_aesthetic_id,normalized_weather,p_temperature_c,p_garment_ids,p_has_weather_tag,p_weather_tag,p_has_aesthetic_id)::text) end;
 insert into public.idempotency_keys(user_id,scope,key,request_hash)
 values(owner_id,'feed_post_create',p_idempotency_key,request_fingerprint) on conflict do nothing;
 select * into stored from public.idempotency_keys
  where user_id=owner_id and scope='feed_post_create' and key=p_idempotency_key for update;
 if stored.expires_at<=now() then
  delete from public.idempotency_keys where user_id=owner_id and scope='feed_post_create' and key=p_idempotency_key;
  insert into public.idempotency_keys(user_id,scope,key,request_hash)
  values(owner_id,'feed_post_create',p_idempotency_key,request_fingerprint) returning * into stored;
 end if;
 if stored.request_hash<>request_fingerprint then raise exception 'idempotency_conflict' using errcode='P0001'; end if;
 if stored.response_body is not null then
  return jsonb_build_object('post_id',stored.response_body->>'post_id','replayed',true);
 end if;
 if p_source_ootd_id is not null then
  select * into source_row from public.ootd_entries where id=p_source_ootd_id and user_id=owner_id for share;
  if not found then raise exception 'ootd_not_found' using errcode='P0002'; end if;
 end if;
 final_aesthetic:=case when p_has_aesthetic_id then p_aesthetic_id else source_row.aesthetic_id end;
 final_tag:=case when p_has_weather_tag then p_weather_tag else source_row.weather_tag end;
 if final_aesthetic is null or (final_tag is not null and final_tag not in ('hot','rain','cloudy','clear','cold','humid','snow'))
 then raise exception 'invalid_feed_post' using errcode='22023'; end if;
 if not exists(select 1 from public.aesthetics where id=final_aesthetic and active)
 then raise exception 'aesthetic_not_found' using errcode='P0002'; end if;
 link_ids:=coalesce(p_garment_ids,(public.g10_ootd_linkable_garments(owner_id,p_source_ootd_id))[1:10]);
 if cardinality(link_ids)=0 then raise exception 'garment_unavailable' using errcode='P0001'; end if;
 insert into public.feed_posts(user_id,source_ootd_id,caption,aesthetic_id,weather_code,temperature_c,visibility,weather_tag)
 values(owner_id,p_source_ootd_id,p_caption,final_aesthetic,normalized_weather,p_temperature_c,'private',final_tag) returning * into result;
 perform public.g10_link_post_items(owner_id,result.id,link_ids);
 response:=jsonb_build_object('post_id',result.id);
 update public.idempotency_keys set response_body=response,response_status=201
  where user_id=owner_id and scope='feed_post_create' and key=p_idempotency_key;
 return response||jsonb_build_object('replayed',false);
end $$;


revoke all on function public.create_my_feed_post(uuid,text,uuid,text,numeric,text,uuid[],boolean,text,boolean) from public,anon,authenticated;
grant execute on function public.create_my_feed_post(uuid,text,uuid,text,numeric,text,uuid[],boolean,text,boolean) to authenticated;


drop function public.update_my_feed_post(uuid,boolean,text,boolean,uuid,boolean,text,boolean,uuid[]);


create function public.update_my_feed_post(
 p_post_id uuid,p_has_caption boolean,p_caption text,p_has_aesthetic_id boolean,p_aesthetic_id uuid,
 p_has_visibility boolean,p_visibility text,p_has_garment_ids boolean,p_garment_ids uuid[],
 p_has_weather_tag boolean default false,p_weather_tag text default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare owner_id uuid:=auth.uid(); current_row public.feed_posts; final_visibility text;
begin
 if owner_id is null then raise exception 'authentication_required' using errcode='42501'; end if;
 if p_post_id is null or p_has_caption is null or p_has_aesthetic_id is null or p_has_visibility is null
 or p_has_weather_tag is null or p_has_garment_ids is null or not(p_has_weather_tag or p_has_caption or p_has_aesthetic_id or p_has_visibility or p_has_garment_ids)
 then raise exception 'invalid_feed_patch' using errcode='22023'; end if;
 if p_has_weather_tag and p_weather_tag is not null and p_weather_tag not in ('hot','rain','cloudy','clear','cold','humid','snow')
 then raise exception 'invalid_feed_patch' using errcode='22023'; end if;
 if p_has_caption and (p_caption is null or length(p_caption)>2000)
 then raise exception 'invalid_caption' using errcode='22023'; end if;
 -- An edit can never leave a post with fewer than one link.
 if p_has_garment_ids and (p_garment_ids is null or cardinality(p_garment_ids) not between 1 and 10)
 then raise exception 'invalid_garment_ids' using errcode='22023'; end if;
 if p_has_aesthetic_id and (p_aesthetic_id is null or not exists(
  select 1 from public.aesthetics where id=p_aesthetic_id and active
 )) then raise exception 'aesthetic_not_found' using errcode='P0002'; end if;
 if p_has_visibility and p_visibility not in ('private','public')
 then raise exception 'invalid_visibility' using errcode='22023'; end if;
 select * into current_row from public.feed_posts
  where id=p_post_id and user_id=owner_id and deleted_at is null for update;
 if not found then raise exception 'feed_post_not_found' using errcode='P0002'; end if;
 if p_has_garment_ids then perform public.g10_link_post_items(owner_id,current_row.id,p_garment_ids); end if;
 final_visibility:=case when p_has_visibility then p_visibility else current_row.visibility end;
 if final_visibility='public' and (
  not exists(select 1 from public.feed_media where post_id=current_row.id and user_id=owner_id and verified_at is not null and deleted_at is null)
  or exists(select 1 from public.feed_media where post_id=current_row.id and user_id=owner_id and verified_at is null and deleted_at is null)
 ) then raise exception 'feed_media_required' using errcode='P0001'; end if;
 if final_visibility='public' and not exists(select 1 from public.feed_post_items where post_id=current_row.id)
 then raise exception 'invalid_feed_state' using errcode='P0001'; end if;
 update public.feed_posts set
  caption=case when p_has_caption then p_caption else caption end,
  aesthetic_id=case when p_has_aesthetic_id then p_aesthetic_id else aesthetic_id end,
  weather_tag=case when p_has_weather_tag then p_weather_tag else weather_tag end,
  visibility=final_visibility
 where id=current_row.id;
 return jsonb_build_object('post_id',current_row.id,'visibility',final_visibility);
end $$;


revoke all on function public.update_my_feed_post(uuid,boolean,text,boolean,uuid,boolean,text,boolean,uuid[],boolean,text) from public,anon,authenticated;
grant execute on function public.update_my_feed_post(uuid,boolean,text,boolean,uuid,boolean,text,boolean,uuid[],boolean,text) to authenticated;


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
