alter table public.garments drop constraint garments_category_check;
alter table public.garments add constraint garments_category_check
 check(category in ('outerwear','top','bottom','dress','shoes','bag','hat','accessory'));
alter table public.feed_post_items drop constraint feed_post_items_category_check;
alter table public.feed_post_items add constraint feed_post_items_category_check
 check(category in ('outerwear','top','bottom','dress','shoes','bag','hat','accessory'));
alter table public.mimic_source_items drop constraint mimic_source_items_category_check;
alter table public.mimic_source_items add constraint mimic_source_items_category_check
 check(category in ('outerwear','top','bottom','dress','shoes','bag','hat','accessory'));

create or replace function public.g12_subcategories(p_category text) returns text[]
language sql immutable set search_path='' as $$
 select case p_category
  when 'top' then array['tshirt', 'shirt', 'blouse', 'knit', 'hoodie', 'sweatshirt', 'sleeveless']
  when 'bottom' then array['jeans', 'slacks', 'shorts', 'mini_skirt', 'long_skirt']
  when 'dress' then array['mini_dress', 'long_dress']
  when 'outerwear' then array['jacket', 'blazer', 'coat', 'cardigan', 'padding']
  when 'shoes' then array['sneakers', 'flats', 'loafers', 'heels', 'boots', 'sandals']
  when 'bag' then array['shoulder_bag', 'tote_bag', 'backpack', 'crossbody_bag']
  when 'hat' then array['baseball_cap', 'bucket_hat', 'beanie', 'beret', 'wide_brim_hat']
  when 'accessory' then array['scarf', 'jewelry']
  else array[]::text[] end
$$;

-- 기존 RPC의 권한과 본문을 보존하고 대분류 검사만 바꾼다.
do $migration$
declare fn record; definition text; old_list constant text := '''outerwear'',''top'',''bottom'',''dress'',''shoes'',''bag'',''accessory''';
 new_list constant text := '''outerwear'',''top'',''bottom'',''dress'',''shoes'',''bag'',''hat'',''accessory''';
 changed integer := 0;
begin
 for fn in select p.oid from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and p.proname in ('update_my_garment','update_my_garment_draft','apply_analysis_result','confirm_my_garment_batch','g14_overlap_regions')
 loop
  definition := pg_get_functiondef(fn.oid);
  if strpos(definition,old_list)=0 then raise exception '분류 검사 위치를 확인하세요: %', fn.oid::regprocedure; end if;
  execute replace(definition,old_list,new_list);
  changed := changed + 1;
 end loop;
 if changed <> 5 then raise exception '분류 검사 대상 RPC 수를 확인하세요'; end if;
end $migration$;

-- 모자의 세부 종류는 사용자가 검수한다. 스카프와 머플러는 한 종류로 표시한다.
update public.garments set version=version+1, category='hat',
 attributes=attributes||'{"category":"hat","subcategory":null,"legacy_subcategory":"hat"}'
 where category='accessory' and attributes->>'subcategory'='hat';
update public.garments set version=version+1, attributes=attributes||'{"subcategory":"scarf","legacy_subcategory":"muffler"}'
 where category='accessory' and attributes->>'subcategory'='muffler';
update public.garment_drafts set version=version+1, user_overrides=user_overrides||
 case (raw_prediction||user_overrides)->>'subcategory'
 when 'hat' then '{"category":"hat","subcategory":null}'::jsonb
 else '{"subcategory":"scarf"}'::jsonb end
 where (raw_prediction||user_overrides)->>'category'='accessory'
 and (raw_prediction||user_overrides)->>'subcategory' in ('hat','muffler');
-- 제품 목록에서 빠진 소분류는 다시 선택할 수 있게 한다.
update public.garments set version=version+1, attributes=attributes||
 jsonb_build_object('legacy_subcategory',attributes->'subcategory','subcategory',null)
 where not public.g12_subcategory_allowed(category,attributes->>'subcategory');
update public.garment_drafts set version=version+1, user_overrides=user_overrides||'{"subcategory":null}'
 where not public.g12_subcategory_allowed((raw_prediction||user_overrides)->>'category',
 (raw_prediction||user_overrides)->>'subcategory');
