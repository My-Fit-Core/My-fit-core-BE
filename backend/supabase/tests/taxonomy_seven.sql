-- 2026-12-02 추구미 7종·dress·소분류·숨은 속성·추천 엔진 기록. Run only against a disposable migrated database; rolls back.
begin;

-- 1. 카탈로그: 7종이 style_id 1~7로 있고, vintage_layered는 y2k_vintage로 합쳐져 비활성이다.
do $$ begin
 if (select string_agg(code||':'||style_id,',' order by style_id) from public.aesthetics where active and style_id is not null)
  <>'minimal:1,casual:2,feminine:3,street:4,y2k_vintage:5,office_classic:6,bohemian:7'
 then raise exception 'FAIL seven style ids'; end if;
 if exists(select 1 from public.aesthetics where code='y2k')
 or not exists(select 1 from public.aesthetics where code='vintage_layered' and not active and style_id is null)
 then raise exception 'FAIL y2k/vintage_layered merge state'; end if;
 if (select label from public.aesthetics where style_id=3)<>'러블리/페미닌' or (select label from public.aesthetics where style_id=4)<>'걸리시 스트릿'
 then raise exception 'FAIL korean labels'; end if;
 begin update public.aesthetics set style_id=8 where code='minimal'; raise exception 'FAIL style_id range';
 exception when check_violation then null; end;
 begin update public.aesthetics set style_id=1 where code='casual'; raise exception 'FAIL style_id unique';
 exception when unique_violation then null; end;
end $$;

-- 2. 합치기 함수의 데이터 이관. from=A, to=B, 다른 추구미 C.
insert into public.aesthetics(id,code,label,definition,version) values
 ('7c000000-0000-4000-8000-00000000000a','fixture_merge_a','A','Test only','fixture'),
 ('7c000000-0000-4000-8000-00000000000b','fixture_merge_b','B','Test only','fixture'),
 ('7c000000-0000-4000-8000-00000000000c','fixture_merge_c','C','Test only','fixture');
insert into auth.users(id) values
 ('7c100000-0000-4000-8000-000000000001'),('7c100000-0000-4000-8000-000000000002'),
 ('7c100000-0000-4000-8000-000000000003'),('7c100000-0000-4000-8000-000000000004');
insert into public.user_aesthetic_preferences(user_id,aesthetic_id,weight,role) values
 -- U1: A main + B sub -> B main(0.7)
 ('7c100000-0000-4000-8000-000000000001','7c000000-0000-4000-8000-00000000000a',0.7,'main'),
 ('7c100000-0000-4000-8000-000000000001','7c000000-0000-4000-8000-00000000000b',0.3,'sub'),
 -- U2: C main + A sub -> C main + B sub(0.4)
 ('7c100000-0000-4000-8000-000000000002','7c000000-0000-4000-8000-00000000000c',0.6,'main'),
 ('7c100000-0000-4000-8000-000000000002','7c000000-0000-4000-8000-00000000000a',0.4,'sub'),
 -- U3: B main + A sub(같은 weight) -> B main 한 행
 ('7c100000-0000-4000-8000-000000000003','7c000000-0000-4000-8000-00000000000b',0.5,'main'),
 ('7c100000-0000-4000-8000-000000000003','7c000000-0000-4000-8000-00000000000a',0.5,'sub'),
 -- U4: C main + A sub + B sub -> C main + B sub(0.3), 보조 1개로 줄어듦
 ('7c100000-0000-4000-8000-000000000004','7c000000-0000-4000-8000-00000000000c',0.5,'main'),
 ('7c100000-0000-4000-8000-000000000004','7c000000-0000-4000-8000-00000000000a',0.3,'sub'),
 ('7c100000-0000-4000-8000-000000000004','7c000000-0000-4000-8000-00000000000b',0.2,'sub');
insert into public.garment_batches(id,user_id,status) values
 ('7c200000-0000-4000-8000-000000000001','7c100000-0000-4000-8000-000000000001','review');
insert into public.garment_assets(id,user_id,batch_id,kind,object_key,content_type,byte_size,verified_at) values
 ('7c300000-0000-4000-8000-000000000001','7c100000-0000-4000-8000-000000000001','7c200000-0000-4000-8000-000000000001','cutout','7c100000-0000-4000-8000-000000000001/a.png','image/png',10,now()),
 ('7c300000-0000-4000-8000-000000000002','7c100000-0000-4000-8000-000000000001','7c200000-0000-4000-8000-000000000001','cutout','7c100000-0000-4000-8000-000000000001/b.png','image/png',10,now()),
 ('7c300000-0000-4000-8000-000000000003','7c100000-0000-4000-8000-000000000001','7c200000-0000-4000-8000-000000000001','cutout','7c100000-0000-4000-8000-000000000001/c.png','image/png',10,now());
insert into public.analysis_jobs(id,user_id,batch_id,status) values
 ('7c400000-0000-4000-8000-000000000001','7c100000-0000-4000-8000-000000000001','7c200000-0000-4000-8000-000000000001','succeeded');
insert into public.garment_drafts(id,user_id,batch_id,job_id,item_index,asset_id,status,raw_prediction,model_version) values
 ('7c500000-0000-4000-8000-000000000001','7c100000-0000-4000-8000-000000000001','7c200000-0000-4000-8000-000000000001','7c400000-0000-4000-8000-000000000001',0,'7c300000-0000-4000-8000-000000000001','confirmed','{"category":"top"}','v1'),
 ('7c500000-0000-4000-8000-000000000002','7c100000-0000-4000-8000-000000000001','7c200000-0000-4000-8000-000000000001','7c400000-0000-4000-8000-000000000001',1,'7c300000-0000-4000-8000-000000000002','confirmed','{"category":"dress"}','v1'),
 ('7c500000-0000-4000-8000-000000000003','7c100000-0000-4000-8000-000000000001','7c200000-0000-4000-8000-000000000001','7c400000-0000-4000-8000-000000000001',2,'7c300000-0000-4000-8000-000000000003','predicted',
  '{"category":"top","aesthetic_scores":[{"aesthetic_id":"7c000000-0000-4000-8000-00000000000a","score":0.7},{"aesthetic_id":"7c000000-0000-4000-8000-00000000000c","score":0.2}]}','v1');
insert into public.garments(id,user_id,source_draft_id,asset_id,category,attributes) values
 ('7c600000-0000-4000-8000-000000000001','7c100000-0000-4000-8000-000000000001','7c500000-0000-4000-8000-000000000001','7c300000-0000-4000-8000-000000000001','top','{"category":"top","subcategory":"tshirt"}'),
 ('7c600000-0000-4000-8000-000000000002','7c100000-0000-4000-8000-000000000001','7c500000-0000-4000-8000-000000000002','7c300000-0000-4000-8000-000000000002','dress','{"category":"dress","subcategory":"mini_dress","sleeve":"short","user_warmth":"thin"}');
insert into public.garment_aesthetic_scores(user_id,garment_id,aesthetic_id,score,model_version) values
 ('7c100000-0000-4000-8000-000000000001','7c600000-0000-4000-8000-000000000001','7c000000-0000-4000-8000-00000000000a',0.9,'v1'),
 ('7c100000-0000-4000-8000-000000000001','7c600000-0000-4000-8000-000000000001','7c000000-0000-4000-8000-00000000000b',0.4,'v1'),
 ('7c100000-0000-4000-8000-000000000001','7c600000-0000-4000-8000-000000000002','7c000000-0000-4000-8000-00000000000a',0.6,'v1');
insert into public.feed_posts(id,user_id,aesthetic_id,visibility) values
 ('7c700000-0000-4000-8000-000000000001','7c100000-0000-4000-8000-000000000001','7c000000-0000-4000-8000-00000000000a','private');
insert into public.feed_post_items(user_id,post_id,garment_id,position,category,aesthetic_scores) values
 ('7c100000-0000-4000-8000-000000000001','7c700000-0000-4000-8000-000000000001','7c600000-0000-4000-8000-000000000002',0,'dress',
  '{"7c000000-0000-4000-8000-00000000000a":0.8,"7c000000-0000-4000-8000-00000000000b":0.5,"7c000000-0000-4000-8000-00000000000c":0.1}');
insert into public.ootd_entries(id,user_id,worn_on,item_snapshot,aesthetic_id) values
 ('7c800000-0000-4000-8000-000000000001','7c100000-0000-4000-8000-000000000001','2026-11-30','[]','7c000000-0000-4000-8000-00000000000a');

select public.g12_merge_aesthetic('7c000000-0000-4000-8000-00000000000a','7c000000-0000-4000-8000-00000000000b');
set constraints all immediate;
do $$ declare got text; begin
 select string_agg(right(user_id::text,1)||':'||right(aesthetic_id::text,1)||':'||role||':'||weight,',' order by user_id,role,aesthetic_id) into got
  from public.user_aesthetic_preferences where user_id::text like '7c100000-%';
 if got<>'1:b:main:0.7,2:c:main:0.6,2:b:sub:0.4,3:b:main:0.5,4:c:main:0.5,4:b:sub:0.3'
 then raise exception 'FAIL merged preferences: %',got; end if;
 select string_agg(right(garment_id::text,1)||':'||right(aesthetic_id::text,1)||':'||score,',' order by garment_id,aesthetic_id) into got
  from public.garment_aesthetic_scores where user_id='7c100000-0000-4000-8000-000000000001';
 if got<>'1:b:0.9,2:b:0.6' then raise exception 'FAIL merged scores: %',got; end if;
 if (select aesthetic_id from public.feed_posts where id='7c700000-0000-4000-8000-000000000001')<>'7c000000-0000-4000-8000-00000000000b'
 or (select aesthetic_id from public.ootd_entries where id='7c800000-0000-4000-8000-000000000001')<>'7c000000-0000-4000-8000-00000000000b'
 then raise exception 'FAIL repointed references'; end if;
 if (select aesthetic_scores from public.feed_post_items where post_id='7c700000-0000-4000-8000-000000000001')
  <>'{"7c000000-0000-4000-8000-00000000000b":0.8,"7c000000-0000-4000-8000-00000000000c":0.1}'::jsonb
 then raise exception 'FAIL feed item score keys'; end if;
 if (select raw_prediction->'aesthetic_scores' from public.garment_drafts where id='7c500000-0000-4000-8000-000000000003')
  <>'[{"aesthetic_id":"7c000000-0000-4000-8000-00000000000b","score":0.7},{"aesthetic_id":"7c000000-0000-4000-8000-00000000000c","score":0.2}]'::jsonb
 then raise exception 'FAIL draft score ids'; end if;
 if exists(select 1 from public.user_aesthetic_preferences where aesthetic_id='7c000000-0000-4000-8000-00000000000a')
 then raise exception 'FAIL leftover preference'; end if;
 begin perform public.g12_merge_aesthetic('7c000000-0000-4000-8000-00000000000b','7c000000-0000-4000-8000-00000000000b');
  raise exception 'FAIL self merge'; exception when invalid_parameter_value then null; end;
end $$;

-- 3. 쓰기 가드: 대분류별 소분류 목록, 액세서리 합집합, 숨은 속성 값.
do $$ begin
 update public.garments set attributes=attributes||'{"subcategory":"long_dress","fit":"slim","off_shoulder":true,"material":"linen"}'
  where id='7c600000-0000-4000-8000-000000000002';
 update public.garments set category='accessory',attributes='{"subcategory":"scarf"}' where id='7c600000-0000-4000-8000-000000000001';
 update public.garments set attributes='{"subcategory":"muffler"}' where id='7c600000-0000-4000-8000-000000000001';
 begin update public.garments set category='top',attributes='{"subcategory":"mini_dress"}' where id='7c600000-0000-4000-8000-000000000001';
  raise exception 'FAIL dress subcategory on top'; exception when invalid_parameter_value then if sqlerrm<>'invalid_garment_subcategory' then raise; end if; end;
 begin update public.garments set attributes=attributes||'{"sleeve":"sideways"}' where id='7c600000-0000-4000-8000-000000000002';
  raise exception 'FAIL sleeve'; exception when invalid_parameter_value then if sqlerrm<>'invalid_garment_attribute' then raise; end if; end;
 begin update public.garments set attributes=attributes||'{"user_warmth":"hot"}' where id='7c600000-0000-4000-8000-000000000002';
  raise exception 'FAIL warmth'; exception when invalid_parameter_value then if sqlerrm<>'invalid_garment_attribute' then raise; end if; end;
 begin update public.garments set attributes=attributes||'{"off_shoulder":"yes"}' where id='7c600000-0000-4000-8000-000000000002';
  raise exception 'FAIL off_shoulder'; exception when invalid_parameter_value then if sqlerrm<>'invalid_garment_attribute' then raise; end if; end;
 begin update public.garments set attributes=attributes||'{"material":"Leather!"}' where id='7c600000-0000-4000-8000-000000000002';
  raise exception 'FAIL material'; exception when invalid_parameter_value then if sqlerrm<>'invalid_garment_attribute' then raise; end if; end;
 -- 새 초안(AI 결과)은 목록 밖 소분류를 null로 바꾸고 잘못된 숨은 속성을 지운다.
 insert into public.garment_assets(id,user_id,batch_id,kind,object_key,content_type,byte_size,verified_at) values
  ('7c300000-0000-4000-8000-000000000004','7c100000-0000-4000-8000-000000000001','7c200000-0000-4000-8000-000000000001','cutout','7c100000-0000-4000-8000-000000000001/d.png','image/png',10,now());
 insert into public.garment_drafts(id,user_id,batch_id,job_id,item_index,asset_id,raw_prediction,model_version) values
  ('7c500000-0000-4000-8000-000000000004','7c100000-0000-4000-8000-000000000001','7c200000-0000-4000-8000-000000000001','7c400000-0000-4000-8000-000000000001',3,'7c300000-0000-4000-8000-000000000004',
   '{"category":"dress","subcategory":"maxi","sleeve":"long","fit":"baggy","warmth":0.4}','v1');
 if (select (raw_prediction||user_overrides)->'subcategory' from public.garment_drafts where id='7c500000-0000-4000-8000-000000000004')<>'null'::jsonb
 or (select raw_prediction ? 'fit' from public.garment_drafts where id='7c500000-0000-4000-8000-000000000004')
 or (select raw_prediction->>'sleeve' from public.garment_drafts where id='7c500000-0000-4000-8000-000000000004')<>'long'
 or (select raw_prediction->>'warmth' from public.garment_drafts where id='7c500000-0000-4000-8000-000000000004')<>'0.4'
 then raise exception 'FAIL draft insert sanitising'; end if;
end $$;

-- 4. 예전 값 정리 함수: 가드를 잠시 끄고 예전 자유 입력 값을 넣은 뒤 정리한다.
alter table public.garments disable trigger accessory_guard;
alter table public.garment_drafts disable trigger accessory_guard;
update public.garments set category='top',attributes='{"subcategory":"tee","sleeve":"half","material":"cotton"}' where id='7c600000-0000-4000-8000-000000000001';
update public.garment_drafts set user_overrides='{"subcategory":"tote","user_warmth":"hot"}' where id='7c500000-0000-4000-8000-000000000003';
alter table public.garments enable trigger accessory_guard;
alter table public.garment_drafts enable trigger accessory_guard;
select public.g12_normalize_garment_taxonomy();
do $$ begin
 if (select attributes from public.garments where id='7c600000-0000-4000-8000-000000000001')
  <>'{"subcategory":null,"legacy_subcategory":"tee","material":"cotton"}'::jsonb
 then raise exception 'FAIL garment normalisation: %',(select attributes from public.garments where id='7c600000-0000-4000-8000-000000000001'); end if;
 if (select user_overrides from public.garment_drafts where id='7c500000-0000-4000-8000-000000000003')<>'{"subcategory":null}'::jsonb
 then raise exception 'FAIL draft normalisation'; end if;
end $$;

-- 5. 사용자 수정 경로: warmth 설정, 대분류만 바꾸면 맞지 않는 소분류를 비운다, dress 초안.
set local role authenticated;
select set_config('request.jwt.claim.sub','7c100000-0000-4000-8000-000000000001',true);
do $$ declare v integer; patched jsonb; listed jsonb; begin
 select version into v from public.garments where id='7c600000-0000-4000-8000-000000000001';
 perform public.update_my_garment('7c600000-0000-4000-8000-000000000001',v,false,null,true,'tshirt',false,null,false,null,true,'warm');
 perform public.update_my_garment('7c600000-0000-4000-8000-000000000001',v+1,true,'bottom',false,null,false,null);
 if (select attributes->'subcategory' from public.garments where id='7c600000-0000-4000-8000-000000000001')<>'null'::jsonb
 or (select attributes->>'user_warmth' from public.garments where id='7c600000-0000-4000-8000-000000000001')<>'warm'
 or (select category from public.garments where id='7c600000-0000-4000-8000-000000000001')<>'bottom'
 then raise exception 'FAIL garment patch warmth/category'; end if;
 begin perform public.update_my_garment('7c600000-0000-4000-8000-000000000001',v+2,false,null,false,null,false,null,false,null,true,'hot');
  raise exception 'FAIL warmth value'; exception when invalid_parameter_value then if sqlerrm<>'invalid_garment_warmth' then raise; end if; end;
 begin perform public.update_my_garment('7c600000-0000-4000-8000-000000000001',v+2,false,null,true,'mini_dress',false,null);
  raise exception 'FAIL cross-category subcategory'; exception when invalid_parameter_value then if sqlerrm<>'invalid_garment_subcategory' then raise; end if; end;
 perform public.update_my_garment('7c600000-0000-4000-8000-000000000001',v+2,false,null,false,null,false,null,false,null,true,null);
 if (select attributes->'user_warmth' from public.garments where id='7c600000-0000-4000-8000-000000000001')<>'null'::jsonb
 then raise exception 'FAIL warmth clear'; end if;
 -- 초안: dress 소분류와 warmth를 고르고 목록 응답에 warmth가 보인다.
 v:=1; -- 새 초안의 version(사용자 역할은 초안 테이블을 직접 읽지 못한다)
 patched:=public.update_my_garment_draft('7c500000-0000-4000-8000-000000000004',v,false,null,true,'long_dress',false,null,false,null,true,'thin');
 if patched#>>'{current_attributes,subcategory}'<>'long_dress' or patched#>>'{current_attributes,warmth}'<>'thin'
 then raise exception 'FAIL draft patch: %',patched; end if;
 begin perform public.update_my_garment_draft('7c500000-0000-4000-8000-000000000004',v+1,false,null,true,'jeans',false,null);
  raise exception 'FAIL draft cross-category'; exception when invalid_parameter_value then if sqlerrm<>'invalid_subcategory' then raise; end if; end;
 patched:=public.update_my_garment_draft('7c500000-0000-4000-8000-000000000004',v+1,true,'top',false,null,false,null);
 if jsonb_typeof(patched#>'{current_attributes,subcategory}')<>'null' then raise exception 'FAIL draft category change keeps subcategory'; end if;
 listed:=public.list_my_garment_drafts('7c200000-0000-4000-8000-000000000001');
 if (select value#>>'{current_attributes,warmth}' from jsonb_array_elements(listed->'items') where value->>'id'='7c500000-0000-4000-8000-000000000004')<>'thin'
 then raise exception 'FAIL listed warmth'; end if;
end $$;
reset role;

-- 6. 추천 확정 때 실제 엔진을 기록한다(생략하면 예약 값 유지).
insert into auth.users(id) values ('7c100000-0000-4000-8000-000000000009');
insert into public.garment_batches(id,user_id,status) values
 ('7c200000-0000-4000-8000-000000000009','7c100000-0000-4000-8000-000000000009','confirmed');
insert into public.garment_assets(id,user_id,batch_id,kind,object_key,content_type,byte_size,verified_at) values
 ('7c300000-0000-4000-8000-000000000009','7c100000-0000-4000-8000-000000000009','7c200000-0000-4000-8000-000000000009','cutout','7c100000-0000-4000-8000-000000000009/a.png','image/png',10,now()),
 ('7c300000-0000-4000-8000-000000000010','7c100000-0000-4000-8000-000000000009','7c200000-0000-4000-8000-000000000009','cutout','7c100000-0000-4000-8000-000000000009/b.png','image/png',10,now());
insert into public.analysis_jobs(id,user_id,batch_id,status) values
 ('7c400000-0000-4000-8000-000000000009','7c100000-0000-4000-8000-000000000009','7c200000-0000-4000-8000-000000000009','succeeded');
insert into public.garment_drafts(id,user_id,batch_id,job_id,item_index,asset_id,status,raw_prediction,model_version) values
 ('7c500000-0000-4000-8000-000000000009','7c100000-0000-4000-8000-000000000009','7c200000-0000-4000-8000-000000000009','7c400000-0000-4000-8000-000000000009',0,'7c300000-0000-4000-8000-000000000009','confirmed','{"category":"dress"}','v1'),
 ('7c500000-0000-4000-8000-000000000010','7c100000-0000-4000-8000-000000000009','7c200000-0000-4000-8000-000000000009','7c400000-0000-4000-8000-000000000009',1,'7c300000-0000-4000-8000-000000000010','confirmed','{"category":"shoes"}','v1');
insert into public.garments(id,user_id,source_draft_id,asset_id,category,attributes) values
 ('7c600000-0000-4000-8000-000000000009','7c100000-0000-4000-8000-000000000009','7c500000-0000-4000-8000-000000000009','7c300000-0000-4000-8000-000000000009','dress','{"subcategory":"mini_dress"}'),
 ('7c600000-0000-4000-8000-000000000010','7c100000-0000-4000-8000-000000000009','7c500000-0000-4000-8000-000000000010','7c300000-0000-4000-8000-000000000010','shoes','{"subcategory":"sneakers"}');
insert into public.weather_snapshots(id,grid_x,grid_y,issued_at,valid_at,fetched_at,source,payload) values
 ('7c900000-0000-4000-8000-000000000009',61,126,date_trunc('hour',now())-interval '1 hour',date_trunc('hour',now()),now(),'kma_short_term',
  '{"temperature_c":21,"feels_like_c":21,"precipitation_probability":0,"precipitation_type":"none","humidity":50,"air_quality":null}');
set local role authenticated;
select set_config('request.jwt.claim.sub','7c100000-0000-4000-8000-000000000009',true);
do $$ declare r jsonb; begin
 r:=public.begin_my_recommendation(61,126,date_trunc('hour',now()),1,'taxonomy-ai',repeat('a',64),'ai-server-recommend-v1','ai-v1',null);
 perform set_config('test.ai_request',r->>'request_id',true); perform set_config('test.ai_token',r->>'reservation_token',true);
 r:=public.begin_my_recommendation(61,126,date_trunc('hour',now()),1,'taxonomy-keep',repeat('b',64),'deterministic-g10-v1','rules-v1',null);
 perform set_config('test.keep_request',r->>'request_id',true); perform set_config('test.keep_token',r->>'reservation_token',true);
end $$;
reset role;
set local role service_role;
do $$ declare outfit jsonb:=jsonb_build_array(jsonb_build_object('rank',1,'scores',jsonb_build_object('weather',0.9,'tpo',null,'aesthetic',0.7,'harmony',0.8),
  'reason_facts',jsonb_build_array('engine:ai'),'explanation','t','explanation_source','template','items',jsonb_build_array(
   jsonb_build_object('garment_id','7c600000-0000-4000-8000-000000000009','slot','dress'),
   jsonb_build_object('garment_id','7c600000-0000-4000-8000-000000000010','slot','shoes'))));
begin
 perform public.store_recommendation(current_setting('test.ai_request')::uuid,current_setting('test.ai_token')::uuid,
  '7c900000-0000-4000-8000-000000000009',false,'[]',outfit,'deterministic-g10-v1:ai-fallback','weather-category-aesthetic-g10-v1;ai=timeout');
 perform public.store_recommendation(current_setting('test.keep_request')::uuid,current_setting('test.keep_token')::uuid,
  '7c900000-0000-4000-8000-000000000009',false,'[]',outfit);
 begin perform public.store_recommendation(gen_random_uuid(),gen_random_uuid(),'7c900000-0000-4000-8000-000000000009',false,'[]',outfit,repeat('x',101),null);
  raise exception 'FAIL long engine version'; exception when invalid_parameter_value then null; end;
end $$;
reset role;
do $$ begin
 if (select engine_version||'|'||rules_version from public.recommendation_requests where id=current_setting('test.ai_request')::uuid)
  <>'deterministic-g10-v1:ai-fallback|weather-category-aesthetic-g10-v1;ai=timeout' then raise exception 'FAIL engine override'; end if;
 if (select engine_version||'|'||rules_version from public.recommendation_requests where id=current_setting('test.keep_request')::uuid)
  <>'deterministic-g10-v1|rules-v1' then raise exception 'FAIL engine kept'; end if;
 if (select count(*) from public.outfit_items i join public.outfit_recommendations o on o.id=i.outfit_id
  where o.request_id=current_setting('test.ai_request')::uuid and i.slot='dress')<>1 then raise exception 'FAIL dress slot stored'; end if;
end $$;
rollback;
