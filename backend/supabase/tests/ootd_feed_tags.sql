-- Run only against a disposable migrated database. Every fixture rolls back.
-- Projection/idempotency evidence also exercises profiles and idempotency_keys through narrow RPCs.
-- feed_post_items/garments link rules are asserted here through the RPCs and in feed_links_mimic.sql.
begin;

insert into auth.users(id) values
 ('77000000-0000-4000-8000-000000000001'),
 ('77000000-0000-4000-8000-000000000002');
select set_config('test.feed_aesthetic',(select id::text from public.aesthetics where active order by id limit 1),true);
-- 2026-10-10: posts link >=1 own closet item; the OOTD snapshot garment now exists.
insert into public.garment_batches(id,user_id,status) values('77300000-0000-4000-8000-000000000001','77000000-0000-4000-8000-000000000001','confirmed');
insert into public.garment_assets(id,user_id,batch_id,kind,object_key,content_type,byte_size,verified_at) values
 ('77300000-0000-4000-8000-000000000002','77000000-0000-4000-8000-000000000001','77300000-0000-4000-8000-000000000001','cutout','77000000-0000-4000-8000-000000000001/feed/top.png','image/png',12,now());
insert into public.analysis_jobs(id,user_id,batch_id,status,completed_at) values
 ('77300000-0000-4000-8000-000000000003','77000000-0000-4000-8000-000000000001','77300000-0000-4000-8000-000000000001','succeeded',now());
insert into public.garment_drafts(id,user_id,batch_id,job_id,item_index,asset_id,status,raw_prediction,model_version) values
 ('77300000-0000-4000-8000-000000000004','77000000-0000-4000-8000-000000000001','77300000-0000-4000-8000-000000000001','77300000-0000-4000-8000-000000000003',0,'77300000-0000-4000-8000-000000000002','confirmed','{"category":"top"}','v1');
insert into public.garments(id,user_id,source_draft_id,asset_id,category,attributes) values
 ('77200000-0000-4000-8000-000000000001','77000000-0000-4000-8000-000000000001','77300000-0000-4000-8000-000000000004','77300000-0000-4000-8000-000000000002','top','{"category":"top"}');
insert into public.ootd_entries(id,user_id,worn_on,visibility,item_snapshot,wear_status) values
 ('77100000-0000-4000-8000-000000000001','77000000-0000-4000-8000-000000000001',current_date-1,'private',
  '[{"garment_id":"77200000-0000-4000-8000-000000000001","category":"top","unavailable":false}]','worn');


set local role authenticated;
select set_config('request.jwt.claim.sub','77000000-0000-4000-8000-000000000001',true);
do $$ declare a uuid:=current_setting('test.feed_aesthetic')::uuid; b uuid; o uuid; p uuid; q uuid; r jsonb; days jsonb;
begin
 select id into b from public.aesthetics where active and id<>a order by id limit 1;
 r:=public.create_my_ootd_with_photo(current_date-2,array['77200000-0000-4000-8000-000000000001'::uuid],null,null,'worn',null,null,null,'tag-ootd-create',null,'hot',a);
 o:=(r->>'ootd_id')::uuid;
 if not exists(select 1 from public.ootd_entries where id=o and weather_tag='hot' and aesthetic_id=a and version=1)
 then raise exception 'FAIL metadata create'; end if;
 begin
  perform public.create_my_ootd_with_photo(current_date-2,array['77200000-0000-4000-8000-000000000001'::uuid],null,null,'worn',null,null,null,'tag-ootd-create',null,'cold',a);
  raise exception 'FAIL changed metadata idempotency';
 exception when raise_exception then if sqlerrm<>'idempotency_conflict' then raise; end if; end;
 begin
  perform public.create_my_ootd_with_photo(current_date-2,array['77200000-0000-4000-8000-000000000001'::uuid],null,null,'worn',null,null,null,'tag-ootd-invalid',null,'wind',a);
  raise exception 'FAIL invalid weather accepted';
 exception when invalid_parameter_value then null; end;
 begin
  perform public.create_my_ootd_with_photo(current_date-2,array['77200000-0000-4000-8000-000000000001'::uuid],null,null,'worn',null,null,null,'tag-ootd-bad-aes',null,'hot',gen_random_uuid());
  raise exception 'FAIL nonexistent aesthetic accepted';
 exception when invalid_parameter_value then null; end;
 r:=public.create_my_feed_post(o,'copied',null,null,null,'tag-feed-copy',null,false,null,false); p:=(r->>'post_id')::uuid;
 if not exists(select 1 from public.feed_posts where id=p and weather_tag='hot' and aesthetic_id=a and visibility='private')
 then raise exception 'FAIL source metadata copy'; end if;
 -- Explicit null means no weather, while explicit aesthetic overrides the source.
 r:=public.create_my_feed_post(o,'override',b,null,null,'tag-feed-explicit',null,true,null,true); q:=(r->>'post_id')::uuid;
 if not exists(select 1 from public.feed_posts where id=q and weather_tag is null and aesthetic_id=b)
 then raise exception 'FAIL explicit source override'; end if;
 perform public.update_my_ootd_with_photo(o,1,false,null,false,null,false,null,false,null,false,null,false,null,false,null,false,null,false,null,true,'snow',true,b);
 if not exists(select 1 from public.ootd_entries where id=o and weather_tag='snow' and aesthetic_id=b and version=2)
 then raise exception 'FAIL metadata-only update/version'; end if;
 r:=public.create_my_feed_post(o,'copied',null,null,null,'tag-feed-copy',null,false,null,false);
 if r->>'post_id'<>p::text or r->>'replayed'<>'true' then raise exception 'FAIL source edit broke replay'; end if;
 if not exists(select 1 from public.feed_posts where id=p and weather_tag='hot' and aesthetic_id=a)
 then raise exception 'FAIL source edit mutated post'; end if;
 days:=public.get_my_ootd_calendar(current_date-2,current_date-2);
 if days->0->>'weather_tag'<>'snow' or days->0->>'aesthetic_id'<>b::text then raise exception 'FAIL calendar representative metadata'; end if;
 begin
  perform public.update_my_ootd_with_photo(o,1,false,null,false,null,false,null,false,null,false,null,false,null,false,null,false,null,false,null,true,null,true,null);
  raise exception 'FAIL stale version accepted';
 exception when raise_exception then if sqlerrm<>'version_conflict' then raise; end if; end;
 -- A normal note edit leaves metadata unchanged.
 perform public.update_my_ootd_with_photo(o,2,false,null,false,null,false,null,false,null,false,null,true,'note',false,null,false,null,false,null);
 if not exists(select 1 from public.ootd_entries where id=o and weather_tag='snow' and aesthetic_id=b and version=3)
 then raise exception 'FAIL omission did not preserve metadata'; end if;
 perform public.update_my_ootd_with_photo(o,3,false,null,false,null,false,null,false,null,false,null,false,null,false,null,false,null,false,null,true,null,true,null);
 if not exists(select 1 from public.ootd_entries where id=o and weather_tag is null and aesthetic_id is null and version=4)
 then raise exception 'FAIL explicit null clear'; end if;
 begin
  perform public.create_my_feed_post(o,'missing aesthetic',null,null,null,'tag-feed-missing',null,false,null,false);
  raise exception 'FAIL missing source aesthetic accepted';
 exception when invalid_parameter_value then null; end;
 begin
  perform public.create_my_feed_post(o,'null aesthetic',null,null,null,'tag-feed-null-aes',null,false,null,true);
  raise exception 'FAIL explicit null aesthetic accepted';
 exception when invalid_parameter_value then null; end;
 perform public.update_my_feed_post(p,false,null,false,null,false,null,false,null,true,'humid');
 if not exists(select 1 from public.feed_posts where id=p and weather_tag='humid' and weather_code='unknown')
 then raise exception 'FAIL feed tag-only patch'; end if;
 perform public.update_my_feed_post(p,false,null,false,null,false,null,false,null,true,null);
 if not exists(select 1 from public.feed_posts where id=p and weather_tag is null)
 then raise exception 'FAIL feed tag clear'; end if;
 perform set_config('test.tag_ootd',o::text,true);
 perform set_config('test.tag_feed',p::text,true);
end $$;
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','77000000-0000-4000-8000-000000000002',true);
do $$ declare o uuid:=current_setting('test.tag_ootd')::uuid; begin
 begin
  perform public.create_my_feed_post(o,'foreign',null,null,null,'tag-feed-foreign',null,false,null,false);
  raise exception 'FAIL copied foreign OOTD';
 exception when no_data_found then null; end;
 begin
  perform public.update_my_ootd_with_photo(o,4,false,null,false,null,false,null,false,null,false,null,false,null,false,null,false,null,false,null,true,'hot',true,null);
  raise exception 'FAIL edited foreign OOTD';
 exception when no_data_found then null; end;
 if exists(select 1 from public.ootd_entries where id=o) then raise exception 'FAIL foreign metadata visible'; end if;
end $$;
reset role;
-- Inactive catalog entries are rejected by OOTD writes, not merely by the BFF.
update public.aesthetics set active=false where id=current_setting('test.feed_aesthetic')::uuid;
set local role authenticated;
select set_config('request.jwt.claim.sub','77000000-0000-4000-8000-000000000001',true);
do $$ begin
 begin
  perform public.update_my_ootd_with_photo(current_setting('test.tag_ootd')::uuid,4,false,null,false,null,false,null,false,null,false,null,false,null,false,null,false,null,false,null,false,null,true,current_setting('test.feed_aesthetic')::uuid);
  raise exception 'FAIL inactive aesthetic accepted';
 exception when invalid_parameter_value then null; end;
end $$;
reset role;
-- New RPC signatures remain authenticated only, projection remains service-only.
do $$ declare r record; begin
 for r in select oid from pg_proc where pronamespace='public'::regnamespace and proname in
 ('create_my_ootd_with_photo','update_my_ootd_with_photo','create_my_feed_post','update_my_feed_post') loop
  if has_function_privilege('anon',r.oid,'EXECUTE') then raise exception 'FAIL anonymous mutation exposed'; end if;
 end loop;
end $$;
rollback;
