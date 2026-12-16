-- 비식별 샘플 구매 사진. 검은 재킷과 흰 셔츠를 함께 검출한다.
-- 사용자는 주문한 재킷 하나만 검수한다. Storage와 AI 출력은 로컬 시험 데이터다.
begin;
insert into auth.users(id) values
 ('b2080000-0000-4000-8000-000000000001'),
 ('b2080000-0000-4000-8000-000000000002');
update public.profiles set ai_notice_accepted_at=now()
 where id='b2080000-0000-4000-8000-000000000001';

set local role authenticated;
select set_config('request.jwt.claim.sub','b2080000-0000-4000-8000-000000000001',true);
do $$
declare
 created jsonb;
 batch_id uuid;
 job jsonb;
begin
 created:=public.create_my_garment_batch('image/png',321,'purchase-photo-create');
 batch_id:=(created#>>'{batch,id}')::uuid;
 perform set_config('test.purchase_batch',batch_id::text,true);
 if public.create_my_garment_batch('image/png',321,'purchase-photo-create') is distinct from created
 then raise exception 'FAIL lost create response duplicated the batch'; end if;
 insert into storage.objects(bucket_id,name,owner_id,metadata)
 values('closet-private',created->>'object_key',auth.uid(),'{"mimetype":"image/png","size":321}');
 perform public.complete_my_garment_upload(batch_id,'purchase-photo-upload','valid');
 job:=public.create_my_analysis_job(batch_id,'purchase-photo-job','bag');
 begin
  perform public.create_my_analysis_job(batch_id,'purchase-photo-job','shoes');
  raise exception '종류가 다른 재요청 허용';
 exception when sqlstate 'P0001' then
  if sqlerrm<>'idempotency_conflict' then raise; end if;
 end;
 if public.create_my_analysis_job(batch_id,'purchase-photo-job','bag') is distinct from job
 then raise exception 'FAIL lost job response duplicated analysis'; end if;
end $$;
reset role;

-- 실제 업로드 객체 대신 Storage 메타데이터를 준비한다.
insert into storage.objects(bucket_id,name,owner_id,metadata)
select 'closet-private',auth.uid()::text||'/'||current_setting('test.purchase_batch')||'/cutouts/item-'||i||'.png',
 auth.uid(),'{"mimetype":"image/png","size":120}'::jsonb from generate_series(0,1) as i;

set local role service_role;
do $$
declare
 job public.analysis_jobs;
 items jsonb;
begin
 select * into strict job from public.claim_analysis_job(120);
 if job.batch_id is distinct from current_setting('test.purchase_batch')::uuid
 then raise exception 'FAIL worker claimed another batch'; end if;
 select jsonb_agg(jsonb_build_object(
  'item_index',i,'client_item_key','item-'||i,'mask_object_key',path,
  'content_type','image/png','byte_size',120,'storage_object_id',fence->>'object_id',
  'storage_updated_at',fence->>'object_updated_at','bbox',jsonb_build_array(0.1,0.1,0.9,0.9),
  'confidence',0.8,'attributes',jsonb_build_object('category',category)) order by i)
 into items
 from (values (0,'top'),(1,'outerwear')) as cutouts(i,category)
 cross join lateral (select job.user_id::text||'/'||job.batch_id::text||'/cutouts/item-'||i||'.png' as path) as keys
 cross join lateral (select public.get_analysis_cutout_fence(job.id,path) as fence) as verified;
 perform public.apply_analysis_result(gen_random_uuid(),job.id,job.attempt,job.lease_token,
  repeat('d',64),'succeeded','{"model":"purchase-photo-fixture"}',items,'[]');
end $$;
reset role;

set local role authenticated;
do $$
declare
 batch_id uuid:=current_setting('test.purchase_batch')::uuid;
 candidates jsonb;
 jacket jsonb;
 draft_id uuid;
 edited jsonb;
 versions jsonb;
 confirmed jsonb;
begin
 candidates:=public.list_my_garment_drafts(batch_id)->'items';
 if jsonb_array_length(candidates) is distinct from 2 then raise exception 'FAIL two drafts expected'; end if;
 select value into strict jacket from jsonb_array_elements(candidates)
 where value#>>'{current_attributes,category}'='outerwear';
 draft_id:=(jacket->>'id')::uuid;
 perform public.update_my_garment_draft(p_draft_id=>draft_id,p_expected_version=>(jacket->>'version')::int,
  p_has_category=>false,p_category=>null,p_has_subcategory=>false,p_subcategory=>null,
  p_has_note=>true,p_note=>'검정 / M',p_has_name=>true,p_name=>'샘플 재킷');
 -- PATCH 응답을 받지 못한 앱은 이전 버전으로 값을 다시 쓸 수 없다.
 begin
  perform public.update_my_garment_draft(draft_id,(jacket->>'version')::int,
   false,null,false,null,true,'검정 / M',true,'샘플 재킷');
  raise exception 'FAIL stale purchase edit was accepted';
 exception when raise_exception then
  if sqlerrm<>'version_conflict' then raise; end if;
 end;
 select value into strict edited from jsonb_array_elements(public.list_my_garment_drafts(batch_id)->'items')
 where value->>'id'=draft_id::text;
 if edited#>>'{current_attributes,name}' is distinct from '샘플 재킷'
 or edited#>>'{current_attributes,note}' is distinct from '검정 / M'
 or (edited->>'version')::int is distinct from (jacket->>'version')::int+1
 then raise exception 'FAIL review could not recover the saved edit'; end if;
 versions:=jsonb_build_object(draft_id::text,(edited->>'version')::int);
 confirmed:=public.confirm_my_garment_batch(batch_id,array[draft_id],versions,'purchase-photo-confirm');
 if public.confirm_my_garment_batch(batch_id,array[draft_id],versions,'purchase-photo-confirm') is distinct from confirmed
 then raise exception 'FAIL lost confirm response duplicated the garment'; end if;
 begin
  perform public.confirm_my_garment_batch(batch_id,array[draft_id],versions,'purchase-photo-different-key');
  raise exception 'FAIL confirmed batch accepted a second key';
 exception when raise_exception then
  if sqlerrm<>'batch_not_reviewable' then raise; end if;
 end;
 begin
  perform public.confirm_my_garment_batch(batch_id,array[draft_id],
   jsonb_build_object(draft_id::text,(jacket->>'version')::int),'purchase-photo-confirm');
  raise exception 'FAIL same key accepted a different review version';
 exception when raise_exception then
  if sqlerrm<>'idempotency_conflict' then raise; end if;
 end;
 if (select count(*) from public.garments where user_id=auth.uid())<>1
 or not exists(select 1 from public.garments where id=(confirmed#>>'{garment_ids,0}')::uuid
  and category='outerwear' and attributes->>'name'='샘플 재킷' and memo='검정 / M')
 then raise exception 'FAIL purchase selection or option was lost'; end if;
 if not exists(select 1 from storage.objects where bucket_id='closet-private'
  and name=auth.uid()::text||'/'||batch_id::text||'/cutouts/item-1.png')
 then raise exception 'FAIL owner cannot read the selected purchase image'; end if;
end $$;

select set_config('request.jwt.claim.sub','b2080000-0000-4000-8000-000000000002',true);
do $$
begin
 if exists(select 1 from public.garments where user_id='b2080000-0000-4000-8000-000000000001')
 or exists(select 1 from storage.objects where bucket_id='closet-private'
  and name like 'b2080000-0000-4000-8000-000000000001/%')
 then raise exception 'FAIL imported purchase was visible to another user'; end if;
end $$;
rollback;
