-- 2026-12-02 사용자 결정: AI 팀 카테고리 체계를 받아들인다(AI configs/categories.yaml).
-- 대분류 7종 = 기존 6종 + dress(원피스). 대분류마다 소분류 목록을 고정한다.
-- 액세서리 소분류는 디자인 목록(2026-11-11: hat·muffler·socks·gloves·eyewear·belt·jewelry)과
-- AI 목록(hat·scarf·jewelry)의 합집합이다(열린 항목: 디자인팀·AI팀 확인 대기).
-- 옷의 숨은 속성(AI 추천 요청용)은 garments.attributes jsonb 키로 둔다. 화면에는 보이지 않는다.
--   sleeve: short|long, fit: oversized|regular|slim, off_shoulder: boolean, material: 영문 소문자 키(최대 40자)
--   user_warmth: thin|normal|warm (사용자가 고른 따뜻함, API 필드 이름은 warmth)
--   AI 분석 callback의 attributes.warmth(0~1 숫자)와 섞이지 않도록 저장 키를 user_warmth로 나눈다.
-- 옷별 추구미 점수는 기존 garment_aesthetic_scores(aesthetic UUID)에 두고 aesthetics.style_id로 바꿔 보낸다.
-- 기존 migration은 고치지 않는다.

-- 1. 대분류: dress 추가
alter table public.garments drop constraint garments_category_check;
alter table public.garments add constraint garments_category_check
 check(category in ('outerwear','top','bottom','dress','shoes','bag','accessory'));
alter table public.feed_post_items drop constraint feed_post_items_category_check;
alter table public.feed_post_items add constraint feed_post_items_category_check
 check(category in ('outerwear','top','bottom','dress','shoes','bag','accessory'));
alter table public.mimic_source_items drop constraint mimic_source_items_category_check;
alter table public.mimic_source_items add constraint mimic_source_items_category_check
 check(category in ('outerwear','top','bottom','dress','shoes','bag','accessory'));

-- 2. 소분류 목록(정본: AI configs/categories.yaml + 액세서리 합집합)
create function public.g12_subcategories(p_category text) returns text[]
language sql immutable set search_path='' as $$
 select case p_category
  when 'top' then array['tshirt','shirt','blouse','knit','hoodie','sweatshirt','sleeveless','inner_tshirt','sleeveless_inner']
  when 'bottom' then array['jeans','slacks','shorts','mini_skirt','midi_skirt','long_skirt']
  when 'dress' then array['mini_dress','long_dress']
  when 'outerwear' then array['jacket','blazer','coat','cardigan','padding']
  when 'shoes' then array['sneakers','flats','loafers','heels','boots','sandals']
  when 'bag' then array['shoulder_bag','tote_bag','backpack','crossbody_bag']
  when 'accessory' then array['hat','muffler','socks','gloves','eyewear','belt','jewelry','scarf']
  else array[]::text[] end
$$;
create function public.g12_subcategory_allowed(p_category text,p_subcategory text) returns boolean
language sql immutable set search_path='' as $$
 select p_subcategory is null or p_subcategory=any(public.g12_subcategories(p_category))
$$;
-- 숨은 속성 하나가 허용 값인지. 키가 없거나 JSON null이면 허용(모름).
create function public.g12_hidden_attribute_valid(p_attributes jsonb,p_key text) returns boolean
language sql immutable set search_path='' as $$
 select not(p_attributes?p_key) or jsonb_typeof(p_attributes->p_key)='null' or case p_key
  when 'sleeve' then jsonb_typeof(p_attributes->p_key)='string' and p_attributes->>p_key in ('short','long')
  when 'fit' then jsonb_typeof(p_attributes->p_key)='string' and p_attributes->>p_key in ('oversized','regular','slim')
  when 'off_shoulder' then jsonb_typeof(p_attributes->p_key)='boolean'
  when 'material' then jsonb_typeof(p_attributes->p_key)='string' and p_attributes->>p_key~'^[a-z][a-z0-9_]{0,39}$'
  when 'user_warmth' then jsonb_typeof(p_attributes->p_key)='string' and p_attributes->>p_key in ('thin','normal','warm')
  else true end
$$;
-- 부작용 없는 조회 함수다. 쓰기 가드가 호출자 권한으로 부르므로 authenticated·service_role에 실행 권한을 준다.
revoke all on function public.g12_subcategories(text),public.g12_subcategory_allowed(text,text),
 public.g12_hidden_attribute_valid(jsonb,text) from public,anon;
grant execute on function public.g12_subcategories(text),public.g12_subcategory_allowed(text,text),
 public.g12_hidden_attribute_valid(jsonb,text) to authenticated,service_role;

-- 3. 기존 데이터 정리(가드 교체 전). 목록 밖 소분류는 null로 두고 원래 값은 legacy_subcategory에 남긴다.
-- 마이그레이션과 SQL 테스트에서 부르는 함수로 둔다. 사용자 역할은 실행할 수 없다.
create function public.g12_normalize_garment_taxonomy() returns void language plpgsql set search_path='' as $$
begin
 update public.garments set attributes=attributes||jsonb_build_object('subcategory',null,'legacy_subcategory',attributes->'subcategory')
  where jsonb_typeof(attributes->'subcategory')='string' and not public.g12_subcategory_allowed(category,attributes->>'subcategory');
 update public.garments set attributes=attributes||jsonb_build_object('subcategory',null,'legacy_subcategory',attributes->'subcategory')
  where attributes?'subcategory' and jsonb_typeof(attributes->'subcategory') not in ('string','null');
 update public.garments g set attributes=g.attributes-(select array_agg(k) from unnest(array['sleeve','fit','off_shoulder','material','user_warmth']) k
   where not public.g12_hidden_attribute_valid(g.attributes,k))
  where exists(select 1 from unnest(array['sleeve','fit','off_shoulder','material','user_warmth']) k where not public.g12_hidden_attribute_valid(g.attributes,k));
 update public.garment_drafts set user_overrides=user_overrides||jsonb_build_object('subcategory',null)
  where jsonb_typeof((raw_prediction||user_overrides)->'subcategory')='string'
  and not public.g12_subcategory_allowed((raw_prediction||user_overrides)->>'category',(raw_prediction||user_overrides)->>'subcategory');
 update public.garment_drafts set user_overrides=user_overrides||jsonb_build_object('subcategory',null)
  where (raw_prediction||user_overrides)?'subcategory' and jsonb_typeof((raw_prediction||user_overrides)->'subcategory') not in ('string','null');
 update public.garment_drafts d set raw_prediction=d.raw_prediction-(select array_agg(k) from unnest(array['sleeve','fit','off_shoulder','material','user_warmth']) k
   where not public.g12_hidden_attribute_valid(d.raw_prediction,k))
  where exists(select 1 from unnest(array['sleeve','fit','off_shoulder','material','user_warmth']) k where not public.g12_hidden_attribute_valid(d.raw_prediction,k));
 update public.garment_drafts d set user_overrides=d.user_overrides-'user_warmth'
  where not public.g12_hidden_attribute_valid(d.user_overrides,'user_warmth');
end $$;
revoke all on function public.g12_normalize_garment_taxonomy() from public,anon,authenticated;
select public.g12_normalize_garment_taxonomy();

-- 4. 쓰기 가드: 함수 이름은 유지(트리거 그대로). 모든 대분류의 소분류 목록과 숨은 속성 값을 검사한다.
-- 초안 INSERT(AI 결과 저장)는 목록 밖 소분류를 null로, 잘못된 숨은 속성을 지워 사용자가 고르게 한다.
-- UPDATE는 값이 바뀔 때만 검사한다(상태만 바꾸는 갱신이 예전 값 때문에 실패하지 않게).
create or replace function public.r7_accessory_guard() returns trigger language plpgsql set search_path='' as $$
declare category text; old_category text; sub text; effective jsonb; old_effective jsonb; k text;
 hidden constant text[]:=array['sleeve','fit','off_shoulder','material','user_warmth'];
begin
 if tg_table_name='garments' then
  category:=new.category; effective:=new.attributes;
  if tg_op='UPDATE' then old_effective:=old.attributes; old_category:=old.category; end if;
 else
  effective:=new.raw_prediction||new.user_overrides; category:=effective->>'category';
  if tg_op='UPDATE' then old_effective:=old.raw_prediction||old.user_overrides; old_category:=old_effective->>'category'; end if;
 end if;
 if effective?'subcategory' and jsonb_typeof(effective->'subcategory') not in ('string','null') then sub:='<invalid>';
 else sub:=effective->>'subcategory'; end if;
 if not public.g12_subcategory_allowed(category,sub) and (tg_op='INSERT'
  or old_effective->'subcategory' is distinct from effective->'subcategory'
  or old_category is distinct from category) then
  if tg_table_name='garment_drafts' and tg_op='INSERT' then
   new.user_overrides:=new.user_overrides||jsonb_build_object('subcategory',null);
  else raise exception 'invalid_garment_subcategory' using errcode='22023'; end if;
 end if;
 foreach k in array hidden loop
  if not public.g12_hidden_attribute_valid(effective,k) and (tg_op='INSERT' or old_effective->k is distinct from effective->k) then
   if tg_table_name='garment_drafts' and tg_op='INSERT' then
    new.raw_prediction:=new.raw_prediction-k; new.user_overrides:=new.user_overrides-k;
   else raise exception 'invalid_garment_attribute' using errcode='22023'; end if;
  end if;
 end loop;
 return new;
end $$;
revoke all on function public.r7_accessory_guard() from public,anon,authenticated;
-- 소분류 필터를 모든 대분류로 넓힌다(GET /garments?category=&subcategory=).
create index garment_subcategory_page on public.garments(user_id,category,(attributes->>'subcategory'),created_at desc,id desc)
 where deleted_at is null;

-- 5. 사용자 수정 경로: 따뜻함(warmth) 추가, dress 허용. 대분류만 바꿔 기존 소분류가 새 대분류 목록 밖이면 소분류를 비운다.
drop function public.update_my_garment(uuid,integer,boolean,text,boolean,text,boolean,text,boolean,text);
drop function public.update_my_garment_draft(uuid,integer,boolean,text,boolean,text,boolean,text,boolean,text);

create function public.update_my_garment(
 p_garment_id uuid,
 p_expected_version integer,
 p_set_category boolean,
 p_category text,
 p_set_subcategory boolean,
 p_subcategory text,
 p_set_memo boolean,
 p_memo text,
 p_set_name boolean default false, p_name text default null,
 p_set_warmth boolean default false, p_warmth text default null
) returns void language plpgsql security definer set search_path='' as $$
declare
 owner_id uuid:=auth.uid();
 current_version integer;
 current_category text;
 next_attributes jsonb;
begin
 if owner_id is null then raise exception 'authentication_required' using errcode='42501'; end if;
 if p_garment_id is null or p_expected_version is null or p_expected_version<1
    or p_set_category is null or p_set_subcategory is null or p_set_memo is null
    or p_set_name is null or p_set_warmth is null
    or not (p_set_category or p_set_subcategory or p_set_memo or p_set_name or p_set_warmth)
 then raise exception 'invalid_garment_patch' using errcode='22023'; end if;
 if p_set_category and (p_category is null or p_category not in ('outerwear','top','bottom','dress','shoes','bag','accessory'))
 then raise exception 'invalid_garment_category' using errcode='22023'; end if;
 if p_set_subcategory and p_subcategory is not null and char_length(p_subcategory)>80
 then raise exception 'invalid_garment_subcategory' using errcode='22023'; end if;
 if p_set_memo and p_memo is not null and char_length(p_memo)>1000
 then raise exception 'invalid_garment_memo' using errcode='22023'; end if;
 if p_set_name and char_length(p_name)>40 then raise exception 'invalid_garment_name' using errcode='22023'; end if;
 if p_set_warmth and p_warmth is not null and p_warmth not in ('thin','normal','warm')
 then raise exception 'invalid_garment_warmth' using errcode='22023'; end if;
 select version,category,attributes into current_version,current_category,next_attributes
 from public.garments
 where id=p_garment_id and user_id=owner_id and deleted_at is null
 for update;
 if not found then raise exception 'garment_not_found' using errcode='P0002'; end if;
 if current_version<>p_expected_version then raise exception 'version_conflict' using errcode='P0001'; end if;

 if p_set_category then next_attributes:=jsonb_set(next_attributes,'{category}',to_jsonb(p_category),true); end if;
 if p_set_subcategory then
  next_attributes:=jsonb_set(next_attributes,'{subcategory}',coalesce(to_jsonb(p_subcategory),'null'::jsonb),true);
 elsif p_set_category and not public.g12_subcategory_allowed(p_category,next_attributes->>'subcategory') then
  next_attributes:=jsonb_set(next_attributes,'{subcategory}','null'::jsonb,true);
 end if;
 if (case when p_set_category then p_category else current_category end) is not null
  and not public.g12_subcategory_allowed(case when p_set_category then p_category else current_category end,
   case when jsonb_typeof(next_attributes->'subcategory')='string' then next_attributes->>'subcategory' end)
 then raise exception 'invalid_garment_subcategory' using errcode='22023'; end if;
 if p_set_name then next_attributes:=next_attributes||jsonb_build_object('name',p_name); end if;
 if p_set_warmth then next_attributes:=next_attributes||jsonb_build_object('user_warmth',p_warmth); end if;
 update public.garments set
  category=case when p_set_category then p_category else category end,
  attributes=next_attributes,
  memo=case when p_set_memo then p_memo else memo end,
  version=version+1
 where id=p_garment_id and user_id=owner_id;
end $$;

create function public.update_my_garment_draft(
 p_draft_id uuid,p_expected_version integer,
 p_has_category boolean,p_category text,p_has_subcategory boolean,p_subcategory text,p_has_note boolean,p_note text,
 p_has_name boolean default false,p_name text default null,
 p_has_warmth boolean default false,p_warmth text default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare owner_id uuid:=auth.uid(); d public.garment_drafts; overrides jsonb; effective jsonb;
begin
 if owner_id is null then raise exception 'authentication_required' using errcode='42501'; end if;
 if p_draft_id is null or p_expected_version is null or p_expected_version<1
 or p_has_category is null or p_has_subcategory is null or p_has_note is null or p_has_name is null or p_has_warmth is null
 then raise exception 'invalid_draft_patch' using errcode='22023'; end if;
 if not (p_has_category or p_has_subcategory or p_has_note or p_has_name or p_has_warmth) then raise exception 'empty_draft_patch' using errcode='22023'; end if;
 if p_has_category and (p_category is null or p_category not in ('outerwear','top','bottom','dress','shoes','bag','accessory'))
 then raise exception 'invalid_category' using errcode='22023'; end if;
 if p_has_subcategory and p_subcategory is not null and length(p_subcategory)>80 then raise exception 'invalid_subcategory' using errcode='22023'; end if;
 if p_has_note and p_note is not null and length(p_note)>1000 then raise exception 'invalid_note' using errcode='22023'; end if;
 if p_has_name and char_length(p_name)>40 then raise exception 'invalid_garment_name' using errcode='22023'; end if;
 if p_has_warmth and p_warmth is not null and p_warmth not in ('thin','normal','warm')
 then raise exception 'invalid_garment_warmth' using errcode='22023'; end if;
 select * into d from public.garment_drafts where id=p_draft_id and user_id=owner_id for update;
 if not found then raise exception 'draft_not_found' using errcode='P0002'; end if;
 if d.version<>p_expected_version then raise exception 'version_conflict' using errcode='P0001'; end if;
 if d.status not in ('predicted','edited') or not exists(select 1 from public.garment_batches where id=d.batch_id and user_id=owner_id and status='review')
 then raise exception 'draft_not_editable' using errcode='P0001'; end if;
 overrides:=d.user_overrides;
 if p_has_category then overrides:=overrides||jsonb_build_object('category',p_category); end if;
 if p_has_subcategory then overrides:=overrides||jsonb_build_object('subcategory',p_subcategory);
 elsif p_has_category and not public.g12_subcategory_allowed(p_category,(d.raw_prediction||overrides)->>'subcategory') then
  overrides:=overrides||jsonb_build_object('subcategory',null);
 end if;
 effective:=d.raw_prediction||overrides;
 if not public.g12_subcategory_allowed(effective->>'category',effective->>'subcategory')
 then raise exception 'invalid_subcategory' using errcode='22023'; end if;
 if p_has_note then overrides:=overrides||jsonb_build_object('note',p_note); end if;
 if p_has_name then overrides:=overrides||jsonb_build_object('name',p_name); end if;
 if p_has_warmth then overrides:=overrides||jsonb_build_object('user_warmth',p_warmth); end if;
 update public.garment_drafts set user_overrides=overrides,status='edited',version=version+1 where id=d.id returning * into d;
 effective:=d.raw_prediction||d.user_overrides;
 return jsonb_build_object(
  'id',d.id,'batch_id',d.batch_id,'item_index',d.item_index,'asset_id',d.asset_id,'status',d.status,
  'predicted_attributes',jsonb_build_object('category',d.raw_prediction->>'category','subcategory',d.raw_prediction->'subcategory'),
  'current_attributes',jsonb_build_object('category',effective->>'category','subcategory',effective->'subcategory','name',overrides->'name','note',effective->'note',
   'warmth',coalesce(overrides->'user_warmth','null'::jsonb)),
  'prediction_confidence',d.raw_prediction->'confidence','version',d.version);
end $$;

create or replace function public.list_my_garment_drafts(p_batch_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare owner_id uuid:=auth.uid(); b public.garment_batches; response jsonb;
begin
 if owner_id is null then raise exception 'authentication_required' using errcode='42501'; end if;
 if p_batch_id is null then raise exception 'invalid_batch_id' using errcode='22023'; end if;
 select * into b from public.garment_batches where id=p_batch_id and user_id=owner_id;
 if not found then raise exception 'batch_not_found' using errcode='P0002'; end if;
 select jsonb_build_object('items',coalesce(jsonb_agg(jsonb_build_object(
  'id',d.id,'batch_id',d.batch_id,'item_index',d.item_index,'asset_id',d.asset_id,'status',d.status,
  'predicted_attributes',jsonb_build_object('category',d.raw_prediction->>'category','subcategory',d.raw_prediction->'subcategory'),
  'current_attributes',jsonb_build_object(
   'category',coalesce(d.user_overrides->>'category',d.raw_prediction->>'category'),
   'subcategory',case when d.user_overrides?'subcategory' then d.user_overrides->'subcategory' else d.raw_prediction->'subcategory' end,
   'name',d.user_overrides->'name',
   'note',case when d.user_overrides?'note' then d.user_overrides->'note' else d.raw_prediction->'note' end,
   'warmth',coalesce(d.user_overrides->'user_warmth','null'::jsonb)),
  'prediction_confidence',d.raw_prediction->'confidence','version',d.version
 ) order by d.item_index),'[]'::jsonb)) into response
 from public.garment_drafts d where d.user_id=owner_id and d.batch_id=b.id;
 return response;
end $$;

revoke all on function public.update_my_garment(uuid,integer,boolean,text,boolean,text,boolean,text,boolean,text,boolean,text) from public, anon;
grant execute on function public.update_my_garment(uuid,integer,boolean,text,boolean,text,boolean,text,boolean,text,boolean,text) to authenticated;
revoke all on function public.update_my_garment_draft(uuid,integer,boolean,text,boolean,text,boolean,text,boolean,text,boolean,text) from public, anon;
grant execute on function public.update_my_garment_draft(uuid,integer,boolean,text,boolean,text,boolean,text,boolean,text,boolean,text) to authenticated;

-- 6. AI 결과 저장·확정 경로: 202610110001_hosted_fixes.sql 본문과 같고 대분류 목록에 dress만 더했다.

create or replace function public.apply_analysis_result(
 p_event_id uuid,p_job_id uuid,p_attempt integer,p_lease_token uuid,p_payload_hash text,
 p_status text,p_model_versions jsonb,p_items jsonb,p_errors jsonb
) returns jsonb language plpgsql security definer set search_path='' as $$
declare j public.analysis_jobs; stored public.idempotency_keys; item jsonb; obj storage.objects; asset_id uuid;
 item_count integer; error_count integer; idx integer; attrs jsonb; response jsonb; expected_prefix text;
 event_fingerprint text; expected_object_key text;
begin
 if p_event_id is null or p_job_id is null or p_attempt is null or p_attempt<1 or p_lease_token is null
 or p_payload_hash is null or length(p_payload_hash)<>64 or p_payload_hash!~'^[0-9a-f]{64}$'
 or p_status not in ('succeeded','partial_failed','failed')
 or jsonb_typeof(p_model_versions) is distinct from 'object' or not exists(select 1 from jsonb_object_keys(p_model_versions))
 or jsonb_typeof(p_items) is distinct from 'array' or jsonb_typeof(p_errors) is distinct from 'array'
 then raise exception 'invalid_callback' using errcode='22023'; end if;
 item_count:=jsonb_array_length(p_items); error_count:=jsonb_array_length(p_errors);
 if item_count>6 or (p_status='succeeded' and (item_count<1 or error_count<>0))
 or (p_status='partial_failed' and (item_count<1 or error_count<1))
 or (p_status='failed' and (item_count<>0 or error_count<1)) then raise exception 'invalid_result_count' using errcode='22023'; end if;
 event_fingerprint:=p_job_id::text||':'||p_attempt::text||':'||p_payload_hash;
 -- Resolve a durable replay before looking at mutable job/lease state.
 select * into stored from public.idempotency_keys where scope='analysis_callback' and key=p_event_id::text for update;
 if found then
  if stored.request_hash<>event_fingerprint then raise exception 'callback_conflict' using errcode='P0001'; end if;
  if stored.response_body is not null then return jsonb_build_object('job_id',p_job_id,'event_id',p_event_id,'applied',false); end if;
 end if;
 select * into j from public.analysis_jobs where id=p_job_id for update;
 if not found then raise exception 'job_not_found' using errcode='P0002'; end if;
 insert into public.idempotency_keys(user_id,scope,key,request_hash,expires_at)
 values(j.user_id,'analysis_callback',p_event_id::text,event_fingerprint,'infinity'::timestamptz) on conflict do nothing;
 select * into stored from public.idempotency_keys where scope='analysis_callback' and key=p_event_id::text for update;
 if stored.user_id<>j.user_id or stored.request_hash<>event_fingerprint then raise exception 'callback_conflict' using errcode='P0001'; end if;
 if stored.response_body is not null then return jsonb_build_object('job_id',p_job_id,'event_id',p_event_id,'applied',false); end if;
 if j.status<>'running' or j.attempt<>p_attempt or j.lease_token is distinct from p_lease_token or j.lease_expires_at<=now()
 then raise exception 'stale_lease' using errcode='P0001'; end if;
 expected_prefix:=j.user_id::text||'/'||j.batch_id::text||'/cutouts/';
 if item_count>0 and (select count(distinct (value->>'item_index')::integer) from jsonb_array_elements(p_items))<>item_count
 then raise exception 'duplicate_item_index' using errcode='22023'; end if;
 if item_count>0 and (select count(distinct value->>'client_item_key') from jsonb_array_elements(p_items))<>item_count
 then raise exception 'duplicate_client_item_key' using errcode='22023'; end if;
 for item in select value from jsonb_array_elements(p_items) loop
  if jsonb_typeof(item) is distinct from 'object' or coalesce(item->>'item_index','')!~'^[0-5]$'
  or coalesce(item->>'client_item_key','')='' or length(item->>'client_item_key')>80
  or coalesce(item->>'mask_object_key','') not like expected_prefix||'%'
  or item->>'content_type' not in ('image/jpeg','image/png','image/webp')
  or coalesce(item->>'byte_size','')!~'^[1-9][0-9]*$' or (item->>'byte_size')::bigint>20971520
  or jsonb_typeof(item->'attributes') is distinct from 'object'
  -- category is one of the six, or JSON null when the BFF moved an out-of-six AI label to ai_category.
  or (jsonb_typeof(item->'attributes'->'category') is distinct from 'null' and coalesce(item->'attributes'->>'category','') not in ('outerwear','top','bottom','dress','shoes','bag','accessory'))
  or (item->'attributes'?'ai_category' and (jsonb_typeof(item->'attributes'->'category') is distinct from 'null'
   or jsonb_typeof(item->'attributes'->'ai_category') is distinct from 'string' or length(item->'attributes'->>'ai_category') not between 1 and 40))
  or jsonb_typeof(item->'bbox') is distinct from 'array' or jsonb_array_length(item->'bbox')<>4
  or jsonb_typeof(item->'bbox'->0) is distinct from 'number' or jsonb_typeof(item->'bbox'->1) is distinct from 'number'
  or jsonb_typeof(item->'bbox'->2) is distinct from 'number' or jsonb_typeof(item->'bbox'->3) is distinct from 'number'
  or (item->'bbox'->>0)::numeric not between 0 and 1 or (item->'bbox'->>1)::numeric not between 0 and 1
  or (item->'bbox'->>2)::numeric not between 0 and 1 or (item->'bbox'->>3)::numeric not between 0 and 1
  or (item->'bbox'->>0)::numeric >= (item->'bbox'->>2)::numeric or (item->'bbox'->>1)::numeric >= (item->'bbox'->>3)::numeric
  or (item?'confidence' and jsonb_typeof(item->'confidence') not in ('number','null'))
  or (jsonb_typeof(item->'confidence')='number' and (item->>'confidence')::numeric not between 0 and 1)
  or substring(item->>'mask_object_key' from length(expected_prefix)+1) !~ '^[A-Za-z0-9][A-Za-z0-9._-]*$'
  then raise exception 'invalid_result_item' using errcode='22023'; end if;
  idx:=(item->>'item_index')::integer;
  expected_object_key:=expected_prefix||'item-'||idx::text||case item->>'content_type'
   when 'image/jpeg' then '.jpg' when 'image/png' then '.png' when 'image/webp' then '.webp' end;
  if item->>'mask_object_key'<>expected_object_key then raise exception 'invalid_cutout_path' using errcode='22023'; end if;
  if coalesce(item->>'storage_object_id','')='' or coalesce(item->>'storage_updated_at','')=''
  then raise exception 'missing_storage_fence' using errcode='22023'; end if;
  select * into obj from storage.objects where bucket_id='closet-private' and name=item->>'mask_object_key' for update;
  -- Hosted storage.objects.owner_id is text. Server-key (worker) uploads leave it NULL; a set owner must be the job user.
  if not found or (obj.owner_id is not null and obj.owner_id<>j.user_id::text)
  or obj.id::text<>item->>'storage_object_id' or obj.updated_at is distinct from (item->>'storage_updated_at')::timestamptz
  or coalesce(obj.metadata->>'mimetype','')<>item->>'content_type'
  or coalesce(obj.metadata->>'size','')!~'^[0-9]+$' or (obj.metadata->>'size')::bigint<>(item->>'byte_size')::bigint
  then raise exception 'cutout_asset_not_verified' using errcode='P0001'; end if;
  insert into public.garment_assets(user_id,batch_id,kind,object_key,content_type,byte_size,verified_at)
  values(j.user_id,j.batch_id,'cutout',item->>'mask_object_key',item->>'content_type',(item->>'byte_size')::bigint,now())
  returning id into asset_id;
  attrs:=(item->'attributes')||jsonb_build_object('client_item_key',item->>'client_item_key','bbox',item->'bbox','confidence',item->'confidence');
  insert into public.garment_drafts(user_id,batch_id,job_id,item_index,asset_id,raw_prediction,model_version)
  values(j.user_id,j.batch_id,j.id,idx,asset_id,attrs,coalesce(p_model_versions->>'attributes',p_model_versions->>'model','unknown'));
 end loop;
 update public.analysis_jobs set status=p_status,progress=100,stage=null,
  result=jsonb_build_object('status',p_status,'model_versions',p_model_versions,'errors',p_errors,'item_count',item_count),
  error_code=case when p_status='failed' then coalesce(p_errors->0->>'code','ANALYSIS_FAILED') else null end,
  lease_token=null,lease_expires_at=null,completed_at=now() where id=j.id;
 update public.garment_batches set status=case when p_status='failed' then 'failed' else 'review' end where id=j.batch_id;
 response:=jsonb_build_object('job_id',p_job_id,'event_id',p_event_id,'applied',true);
 update public.idempotency_keys set response_body=response,response_status=200
 where user_id=j.user_id and scope='analysis_callback' and key=p_event_id::text;
 return response;
end $$;

create or replace function public.confirm_my_garment_batch(p_batch_id uuid,p_draft_ids uuid[],p_versions jsonb,p_idempotency_key text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare owner_id uuid:=auth.uid(); b public.garment_batches; d public.garment_drafts; stored public.idempotency_keys;
 request_fingerprint text; effective jsonb; garment_ids jsonb:='[]'::jsonb; garment_id uuid; response jsonb; n integer;
begin
 if owner_id is null then raise exception 'authentication_required' using errcode='42501'; end if;
 if p_batch_id is null or cardinality(p_draft_ids) is null or cardinality(p_draft_ids) not between 1 and 6
 or exists(select 1 from unnest(p_draft_ids) x where x is null)
 or (select count(distinct x) from unnest(p_draft_ids) x)<>cardinality(p_draft_ids)
 or jsonb_typeof(p_versions) is distinct from 'object'
 or (select count(*) from jsonb_object_keys(p_versions))<>cardinality(p_draft_ids)
 or exists(select 1 from jsonb_object_keys(p_versions) k where not(k=any(select x::text from unnest(p_draft_ids) x)))
 then raise exception 'invalid_draft_ids' using errcode='22023'; end if;
 if p_idempotency_key is null or length(p_idempotency_key) not between 8 and 128
 or p_idempotency_key !~ '^[A-Za-z0-9._:-]+$' then raise exception 'invalid_idempotency_key' using errcode='22023'; end if;
 request_fingerprint:=md5(p_batch_id::text||':'||(select string_agg(x::text||'='||(p_versions->>x::text),',' order by x) from unnest(p_draft_ids) x));
 insert into public.idempotency_keys(user_id,scope,key,request_hash)
 values(owner_id,'garment_batch_confirm',p_idempotency_key,request_fingerprint) on conflict do nothing;
 select * into stored from public.idempotency_keys where user_id=owner_id and scope='garment_batch_confirm' and key=p_idempotency_key for update;
 if stored.expires_at<=now() then
  delete from public.idempotency_keys where user_id=owner_id and scope='garment_batch_confirm' and key=p_idempotency_key;
  insert into public.idempotency_keys(user_id,scope,key,request_hash)
  values(owner_id,'garment_batch_confirm',p_idempotency_key,request_fingerprint) returning * into stored;
 end if;
 if stored.request_hash<>request_fingerprint then raise exception 'idempotency_conflict' using errcode='P0001'; end if;
 if stored.response_body is not null then return stored.response_body; end if;
 select * into b from public.garment_batches where id=p_batch_id and user_id=owner_id for update;
 if not found then raise exception 'batch_not_found' using errcode='P0002'; end if;
 if b.status<>'review' then raise exception 'batch_not_reviewable' using errcode='P0001'; end if;
 if not exists(select 1 from public.analysis_jobs where user_id=owner_id and batch_id=b.id and status in ('succeeded','partial_failed'))
 then raise exception 'analysis_not_reviewable' using errcode='P0001'; end if;
 select count(*) into n from public.garment_drafts where user_id=owner_id and batch_id=b.id and id=any(p_draft_ids);
 if n<>cardinality(p_draft_ids) then raise exception 'invalid_draft_ids' using errcode='22023'; end if;
 for d in select * from public.garment_drafts where user_id=owner_id and batch_id=b.id and id=any(p_draft_ids) order by id for update loop
  if d.status not in ('predicted','edited') then raise exception 'invalid_draft_state' using errcode='P0001'; end if;
  if (p_versions->>d.id::text) is null or (p_versions->>d.id::text)!~'^[1-9][0-9]*$'
  or (p_versions->>d.id::text)::integer<>d.version then raise exception 'version_conflict' using errcode='P0001'; end if;
  if not exists(select 1 from public.garment_assets where id=d.asset_id and user_id=owner_id and batch_id=b.id and kind='cutout' and verified_at is not null and deleted_at is null)
  then raise exception 'asset_not_ready' using errcode='P0001'; end if;
  effective:=d.raw_prediction||d.user_overrides;
  -- A null/unknown category (AI label outside the six) must be chosen by the user before saving.
  if coalesce(effective->>'category','') not in ('outerwear','top','bottom','dress','shoes','bag','accessory') then raise exception 'invalid_category' using errcode='22023'; end if;
  insert into public.garments(user_id,source_draft_id,asset_id,category,color_hex,pattern,formality,activity,attributes,memo)
  values(owner_id,d.id,d.asset_id,effective->>'category',effective->>'color_hex',effective->>'pattern',
   nullif(effective->>'formality','')::numeric,nullif(effective->>'activity','')::numeric,effective,effective->>'note')
  returning id into garment_id;
  -- N4: carry the AI per-garment aesthetic scores (raw_prediction.aesthetic_scores = [{aesthetic_id,score}]) into
  -- garment_aesthetic_scores. Malformed/unknown entries are skipped; no scores = no rows (neutral 0.5 downstream).
  insert into public.garment_aesthetic_scores(user_id,garment_id,aesthetic_id,score,model_version)
  select owner_id,garment_id,a.id,max(s.score),coalesce(d.model_version,'unknown')
  from (select case when jsonb_typeof(e)='object' and coalesce(e->>'aesthetic_id','')~*'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
          then (e->>'aesthetic_id')::uuid end as aesthetic_id,
         case when jsonb_typeof(e->'score')='number' and (e->>'score')::numeric between 0 and 1 then (e->>'score')::numeric end as score
        from jsonb_array_elements(case when jsonb_typeof(d.raw_prediction->'aesthetic_scores')='array'
          then d.raw_prediction->'aesthetic_scores' else '[]'::jsonb end) e) s
  join public.aesthetics a on a.id=s.aesthetic_id
  where s.score is not null
  group by a.id;
  garment_ids:=garment_ids||jsonb_build_array(garment_id);
 end loop;
 update public.garment_drafts set status=case when id=any(p_draft_ids) then 'confirmed' else 'rejected' end,version=version+1
 where user_id=owner_id and batch_id=b.id;
 update public.garment_batches set status='confirmed' where id=b.id;
 response:=jsonb_build_object('batch_id',b.id,'garment_ids',garment_ids);
 update public.idempotency_keys set response_body=response,response_status=201
 where user_id=owner_id and scope='garment_batch_confirm' and key=p_idempotency_key;
 return response;
end $$;
