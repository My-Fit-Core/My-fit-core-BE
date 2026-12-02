drop function public.update_my_garment(uuid,integer,boolean,text,boolean,text,boolean,text);
drop function public.update_my_garment_draft(uuid,integer,boolean,text,boolean,text,boolean,text);

create or replace function public.update_my_garment(
 p_garment_id uuid,
 p_expected_version integer,
 p_set_category boolean,
 p_category text,
 p_set_subcategory boolean,
 p_subcategory text,
 p_set_memo boolean,
 p_memo text,
 p_set_name boolean default false, p_name text default null
) returns void language plpgsql security definer set search_path='' as $$
declare
 owner_id uuid:=auth.uid();
 current_version integer;
 next_attributes jsonb;
begin
 if owner_id is null then raise exception 'authentication_required' using errcode='42501'; end if;
 if p_garment_id is null or p_expected_version is null or p_expected_version<1
    or p_set_category is null or p_set_subcategory is null or p_set_memo is null
    or p_set_name is null or not (p_set_category or p_set_subcategory or p_set_memo or p_set_name)
 then raise exception 'invalid_garment_patch' using errcode='22023'; end if;
 if p_set_category and (p_category is null or p_category not in ('outerwear','top','bottom','shoes','bag','accessory'))
 then raise exception 'invalid_garment_category' using errcode='22023'; end if;
 if p_set_subcategory and p_subcategory is not null and char_length(p_subcategory)>80
 then raise exception 'invalid_garment_subcategory' using errcode='22023'; end if;
 if p_set_memo and p_memo is not null and char_length(p_memo)>1000
 then raise exception 'invalid_garment_memo' using errcode='22023'; end if;

 if p_set_name and char_length(p_name)>40 then raise exception 'invalid_garment_name' using errcode='22023'; end if;
 select version,attributes into current_version,next_attributes
 from public.garments
 where id=p_garment_id and user_id=owner_id and deleted_at is null
 for update;
 if not found then raise exception 'garment_not_found' using errcode='P0002'; end if;
 if current_version<>p_expected_version then raise exception 'version_conflict' using errcode='P0001'; end if;

 if p_set_category then next_attributes:=jsonb_set(next_attributes,'{category}',to_jsonb(p_category),true); end if;
 if p_set_subcategory then
  next_attributes:=jsonb_set(next_attributes,'{subcategory}',coalesce(to_jsonb(p_subcategory),'null'::jsonb),true);
 end if;
 if p_set_name then next_attributes:=next_attributes||jsonb_build_object('name',p_name); end if;
 update public.garments set
  category=case when p_set_category then p_category else category end,
  attributes=next_attributes,
  memo=case when p_set_memo then p_memo else memo end,
  version=version+1
 where id=p_garment_id and user_id=owner_id;
end $$;

create or replace function public.update_my_garment_draft(
 p_draft_id uuid,p_expected_version integer,
 p_has_category boolean,p_category text,p_has_subcategory boolean,p_subcategory text,p_has_note boolean,p_note text,
 p_has_name boolean default false,p_name text default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare owner_id uuid:=auth.uid(); d public.garment_drafts; overrides jsonb; effective jsonb;
begin
 if owner_id is null then raise exception 'authentication_required' using errcode='42501'; end if;
 if p_draft_id is null or p_expected_version is null or p_expected_version<1
 or p_has_category is null or p_has_subcategory is null or p_has_note is null or p_has_name is null
 then raise exception 'invalid_draft_patch' using errcode='22023'; end if;
 if not (p_has_category or p_has_subcategory or p_has_note or p_has_name) then raise exception 'empty_draft_patch' using errcode='22023'; end if;
 if p_has_category and (p_category is null or p_category not in ('outerwear','top','bottom','shoes','bag','accessory'))
 then raise exception 'invalid_category' using errcode='22023'; end if;
 if p_has_subcategory and p_subcategory is not null and length(p_subcategory)>80 then raise exception 'invalid_subcategory' using errcode='22023'; end if;
 if p_has_note and p_note is not null and length(p_note)>1000 then raise exception 'invalid_note' using errcode='22023'; end if;
 if p_has_name and char_length(p_name)>40 then raise exception 'invalid_garment_name' using errcode='22023'; end if;
 select * into d from public.garment_drafts where id=p_draft_id and user_id=owner_id for update;
 if not found then raise exception 'draft_not_found' using errcode='P0002'; end if;
 if d.version<>p_expected_version then raise exception 'version_conflict' using errcode='P0001'; end if;
 if d.status not in ('predicted','edited') or not exists(select 1 from public.garment_batches where id=d.batch_id and user_id=owner_id and status='review')
 then raise exception 'draft_not_editable' using errcode='P0001'; end if;
 overrides:=d.user_overrides;
 if p_has_category then overrides:=overrides||jsonb_build_object('category',p_category); end if;
 if p_has_subcategory then overrides:=overrides||jsonb_build_object('subcategory',p_subcategory); end if;
 if p_has_note then overrides:=overrides||jsonb_build_object('note',p_note); end if;
 if p_has_name then overrides:=overrides||jsonb_build_object('name',p_name); end if;
 update public.garment_drafts set user_overrides=overrides,status='edited',version=version+1 where id=d.id returning * into d;
 effective:=d.raw_prediction||d.user_overrides;
 return jsonb_build_object(
  'id',d.id,'batch_id',d.batch_id,'item_index',d.item_index,'asset_id',d.asset_id,'status',d.status,
  'predicted_attributes',jsonb_build_object('category',d.raw_prediction->>'category','subcategory',d.raw_prediction->'subcategory'),
  'current_attributes',jsonb_build_object('category',effective->>'category','subcategory',effective->'subcategory','name',overrides->'name','note',effective->'note'),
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
   'note',case when d.user_overrides?'note' then d.user_overrides->'note' else d.raw_prediction->'note' end),
  'prediction_confidence',d.raw_prediction->'confidence','version',d.version
 ) order by d.item_index),'[]'::jsonb)) into response
 from public.garment_drafts d where d.user_id=owner_id and d.batch_id=b.id;
 return response;
end $$;

revoke all on function public.update_my_garment(uuid,integer,boolean,text,boolean,text,boolean,text,boolean,text) from public, anon;
grant execute on function public.update_my_garment(uuid,integer,boolean,text,boolean,text,boolean,text,boolean,text) to authenticated;
revoke all on function public.update_my_garment_draft(uuid,integer,boolean,text,boolean,text,boolean,text,boolean,text) from public, anon;
grant execute on function public.update_my_garment_draft(uuid,integer,boolean,text,boolean,text,boolean,text,boolean,text) to authenticated;
