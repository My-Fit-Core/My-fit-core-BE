-- 2026-12-02 이슈 #11: 겹침 반려(migration 20261202090005). 모든 fixture는 rollback한다.
begin;
insert into auth.users(id) values ('b1400000-0000-4000-8000-000000000001'),('b1400000-0000-4000-8000-000000000002');
update public.profiles set ai_notice_accepted_at=now() where id='b1400000-0000-4000-8000-000000000001';
insert into public.garment_batches(id,user_id,status) values
 ('b1410000-0000-4000-8000-000000000001','b1400000-0000-4000-8000-000000000001','processing'),
 ('b1410000-0000-4000-8000-000000000002','b1400000-0000-4000-8000-000000000001','processing');
insert into public.garment_assets(user_id,batch_id,kind,object_key,content_type,byte_size,verified_at) values
 ('b1400000-0000-4000-8000-000000000001','b1410000-0000-4000-8000-000000000002','source','b1400000-0000-4000-8000-000000000001/b1410000-0000-4000-8000-000000000002/source.jpg','image/jpeg',100,now());
-- 기존 worker 경로: 임대 중인 작업. AI v1 경로: queued 작업(begin_analysis_ai_dispatch가 임대한다).
insert into public.analysis_jobs(id,user_id,batch_id,status,attempt,max_attempts,lease_token,lease_expires_at) values
 ('b1420000-0000-4000-8000-000000000001','b1400000-0000-4000-8000-000000000001','b1410000-0000-4000-8000-000000000001','running',1,3,
  'b1430000-0000-4000-8000-000000000001',now()+interval '10 minutes');
insert into public.analysis_jobs(id,user_id,batch_id,status) values
 ('b1420000-0000-4000-8000-000000000002','b1400000-0000-4000-8000-000000000001','b1410000-0000-4000-8000-000000000002','queued');

-- 1. 사용자는 원본(overlap_report)과 서버 RPC에 닿지 못한다. projection(overlap_regions)만 읽는다.
do $$ begin
 if has_column_privilege('authenticated','public.analysis_jobs','overlap_report','SELECT') then raise exception 'FAIL overlap_report readable'; end if;
 if not has_column_privilege('authenticated','public.analysis_jobs','overlap_regions','SELECT') then raise exception 'FAIL overlap_regions not readable'; end if;
 if has_column_privilege('authenticated','public.analysis_jobs','overlap_regions','UPDATE') then raise exception 'FAIL overlap_regions writable'; end if;
end $$;
set local role authenticated;
select set_config('request.jwt.claim.sub','b1400000-0000-4000-8000-000000000001',true);
do $$ begin
 begin perform overlap_report from public.analysis_jobs; raise exception 'FAIL overlap_report selectable';
 exception when insufficient_privilege then null; end;
 begin perform public.apply_analysis_overlap_result(gen_random_uuid(),gen_random_uuid(),1,gen_random_uuid(),repeat('a',64),'{"m":"1"}',
  '[{"code":"GARMENTS_OVERLAP"}]','[]'); raise exception 'FAIL legacy overlap RPC exposed';
 exception when insufficient_privilege then null; end;
 begin perform public.apply_analysis_ai_overlap_result(gen_random_uuid(),repeat('a',64),'{"m":"1"}','[{"code":"GARMENTS_OVERLAP"}]','[]');
  raise exception 'FAIL v1 overlap RPC exposed'; exception when insufficient_privilege then null; end;
 begin perform public.g14_overlap_regions('[]'); raise exception 'FAIL overlap helper exposed';
 exception when insufficient_privilege then null; end;
end $$;
reset role;

-- 2. 형식 검사: 틀리면 invalid_overlaps(22023). 반려 코드가 아니면 invalid_callback.
-- g14_overlap_regions는 security definer RPC 안에서만 쓰인다. 직접 검사는 소유자 역할로 한다.
do $$ declare good jsonb:='[{"index":0,"bbox":[0.18,0.12,0.62,0.58],"category":"top","occluded_ratio":0.12,"overlapped_by":[1]},
 {"index":1,"bbox":[0.42,0.2,0.86,0.74],"category":"outerwear","occluded_ratio":0,"overlapped_by":[]}]';
 bad jsonb; begin
 if public.g14_overlap_regions(good)<>'[{"bbox":[0.18,0.12,0.62,0.58],"category":"top","overlapped_by_count":1},
  {"bbox":[0.42,0.2,0.86,0.74],"category":"outerwear","overlapped_by_count":0}]'::jsonb then raise exception 'FAIL projection'; end if;
 foreach bad in array array[
  '{"a":1}'::jsonb,
  (select jsonb_agg(jsonb_build_object('index',n,'bbox','[0.1,0.1,0.2,0.2]'::jsonb,'category','top','occluded_ratio',0,'overlapped_by','[]'::jsonb)) from generate_series(0,20) n),
  '[{"index":0,"bbox":[0.1,0.1,1.2,0.5],"category":"top","occluded_ratio":0.1,"overlapped_by":[]}]',
  '[{"index":0,"bbox":[0.6,0.1,0.2,0.5],"category":"top","occluded_ratio":0.1,"overlapped_by":[]}]',
  '[{"index":0,"bbox":[0.1,0.1,0.2,0.5],"category":"top","occluded_ratio":1.5,"overlapped_by":[]}]',
  '[{"index":0,"bbox":[0.1,0.1,0.2,0.5],"category":"other","occluded_ratio":0.1,"overlapped_by":[]}]',
  '[{"index":0,"bbox":[0.1,0.1,0.2,0.5],"category":"top","occluded_ratio":0.1,"overlapped_by":[7]}]',
  '[{"index":0,"bbox":[0.1,0.1,0.2,0.5],"category":"top","occluded_ratio":0.1,"overlapped_by":[0]}]',
  '[{"index":0,"bbox":[0.1,0.1,0.2,0.5],"category":"top","occluded_ratio":0.1,"overlapped_by":[]},{"index":0,"bbox":[0.1,0.1,0.2,0.5],"category":"top","occluded_ratio":0.1,"overlapped_by":[]}]',
  '[{"index":0,"bbox":[0.1,0.1,0.2,0.5],"category":"top","occluded_ratio":0.1,"overlapped_by":[1,1]},{"index":1,"bbox":[0.1,0.1,0.2,0.5],"category":"top","occluded_ratio":0,"overlapped_by":[]}]',
  '[{"index":0,"bbox":[0.1,0.1,0.2,0.5],"category":"top","occluded_ratio":0.1,"overlapped_by":[],"extra":1}]'
 ] loop
  begin perform public.g14_overlap_regions(bad); raise exception 'FAIL accepted %',bad;
  exception when invalid_parameter_value then null; end;
 end loop;
 set local role service_role;
 begin perform public.apply_analysis_overlap_result(gen_random_uuid(),'b1420000-0000-4000-8000-000000000001',1,
  'b1430000-0000-4000-8000-000000000001',repeat('a',64),'{"m":"1"}','[{"code":"MODEL_UNAVAILABLE","message":"x","client_item_key":null}]',good);
  raise exception 'FAIL non-overlap code accepted'; exception when invalid_parameter_value then null; end;
 if (select status from public.analysis_jobs where id='b1420000-0000-4000-8000-000000000001')<>'running' then raise exception 'FAIL rejected call changed job'; end if;
end $$;

-- 3. 기존 worker 경로: 반려 적용, 재전송은 바꾸지 않음, 다른 본문은 충돌.
do $$ declare good jsonb:='[{"index":0,"bbox":[0.18,0.12,0.62,0.58],"category":"top","occluded_ratio":0.12,"overlapped_by":[1]},
 {"index":1,"bbox":[0.42,0.2,0.86,0.74],"category":"outerwear","occluded_ratio":0,"overlapped_by":[]}]';
 other jsonb:='[{"index":0,"bbox":[0.1,0.1,0.2,0.2],"category":"bag","occluded_ratio":0.5,"overlapped_by":[]}]';
 errs jsonb:='[{"code":"GARMENTS_OVERLAP","message":"겹침","client_item_key":null}]';
 ev uuid:='b1440000-0000-4000-8000-000000000001'; applied jsonb; j public.analysis_jobs; before jsonb; begin
 applied:=public.apply_analysis_overlap_result(ev,'b1420000-0000-4000-8000-000000000001',1,'b1430000-0000-4000-8000-000000000001',
  repeat('d',64),'{"m":"1"}',errs,good);
 if applied->>'applied'<>'true' then raise exception 'FAIL legacy apply %',applied; end if;
 select * into j from public.analysis_jobs where id='b1420000-0000-4000-8000-000000000001';
 if j.status<>'failed' or j.error_code<>'GARMENTS_OVERLAP' or j.lease_token is not null or j.overlap_report<>good
 or jsonb_array_length(j.overlap_regions)<>2 or j.overlap_regions::text like '%occluded%' or j.overlap_regions::text like '%index%'
 or (select status from public.garment_batches where id='b1410000-0000-4000-8000-000000000001')<>'failed'
 or exists(select 1 from public.garment_drafts where job_id=j.id) or exists(select 1 from public.garment_assets where batch_id=j.batch_id and kind='cutout')
 then raise exception 'FAIL legacy state %',row_to_json(j); end if;
 before:=j.overlap_regions;
 applied:=public.apply_analysis_overlap_result(ev,'b1420000-0000-4000-8000-000000000001',1,'b1430000-0000-4000-8000-000000000001',
  repeat('d',64),'{"m":"1"}',errs,good);
 if applied->>'applied'<>'false' or (select overlap_regions from public.analysis_jobs where id=j.id)<>before then raise exception 'FAIL legacy replay'; end if;
 begin perform public.apply_analysis_overlap_result(ev,'b1420000-0000-4000-8000-000000000001',1,'b1430000-0000-4000-8000-000000000001',
  repeat('e',64),'{"m":"1"}',errs,other); raise exception 'FAIL legacy different body accepted';
 exception when raise_exception then if sqlerrm<>'callback_conflict' then raise; end if; end;
 begin perform public.apply_analysis_overlap_result(gen_random_uuid(),'b1420000-0000-4000-8000-000000000001',1,'b1430000-0000-4000-8000-000000000001',
  repeat('f',64),'{"m":"1"}',errs,other); raise exception 'FAIL new event on finished job accepted';
 exception when raise_exception then if sqlerrm<>'stale_lease' then raise; end if; end;
 if (select overlap_report from public.analysis_jobs where id=j.id)<>good then raise exception 'FAIL regions changed after conflict'; end if;
end $$;

-- 4. AI v1 경로: 저장한 회차 값으로 적용한다. 재전송은 applied=false다.
do $$ declare begun jsonb; ai uuid; applied jsonb;
 good jsonb:='[{"index":0,"bbox":[0.05,0.1,0.5,0.9],"category":"dress","occluded_ratio":0.07,"overlapped_by":[1,2]},
  {"index":1,"bbox":[0.4,0.3,0.7,0.6],"category":"bag","occluded_ratio":0,"overlapped_by":[]},
  {"index":2,"bbox":[0.3,0.5,0.6,0.95],"category":"accessory","occluded_ratio":0,"overlapped_by":[]}]';
 errs jsonb:='[{"code":"GARMENTS_OVERLAP","message":"겹침","client_item_key":null}]'; begin
 begun:=public.begin_analysis_ai_dispatch('b1420000-0000-4000-8000-000000000002',900); ai:=(begun->>'ai_job_id')::uuid;
 perform public.finish_analysis_ai_dispatch(ai,true,null);
 applied:=public.apply_analysis_ai_overlap_result(ai,repeat('a',64),'{"model":"m1"}',errs,good);
 if applied->>'applied'<>'true' or (applied->>'job_id')::uuid<>'b1420000-0000-4000-8000-000000000002' then raise exception 'FAIL v1 apply %',applied; end if;
 if (select error_code from public.analysis_jobs where id='b1420000-0000-4000-8000-000000000002')<>'GARMENTS_OVERLAP'
 or (select overlap_regions#>>'{0,overlapped_by_count}' from public.analysis_jobs where id='b1420000-0000-4000-8000-000000000002')<>'2'
 or (select status from public.analysis_ai_dispatches where ai_job_id=ai)<>'completed'
 or (select status from public.garment_batches where id='b1410000-0000-4000-8000-000000000002')<>'failed'
 then raise exception 'FAIL v1 state'; end if;
 applied:=public.apply_analysis_ai_overlap_result(ai,repeat('a',64),'{"model":"m1"}',errs,good);
 if applied->>'applied'<>'false' then raise exception 'FAIL v1 replay %',applied; end if;
end $$;
reset role;

-- 5. 사용자: 자기 작업의 projection만 읽는다. 재시도는 거절된다. 실패한 배치로는 새 분석을 만들 수 없다. 새 배치는 만들 수 있다.
set local role authenticated;
select set_config('request.jwt.claim.sub','b1400000-0000-4000-8000-000000000001',true);
do $$ declare regions jsonb; created jsonb; begin
 select overlap_regions into regions from public.analysis_jobs where id='b1420000-0000-4000-8000-000000000001';
 if jsonb_array_length(regions)<>2 or regions#>>'{0,category}'<>'top' then raise exception 'FAIL owner regions %',regions; end if;
 begin perform public.retry_my_analysis_job('b1420000-0000-4000-8000-000000000001','retry-overlap-1'); raise exception 'FAIL overlap retried';
 exception when raise_exception then if sqlerrm<>'job_not_retryable' then raise; end if; end;
 if (select status from public.analysis_jobs where id='b1420000-0000-4000-8000-000000000001')<>'failed' then raise exception 'FAIL retry changed job'; end if;
 begin perform public.create_my_analysis_job('b1410000-0000-4000-8000-000000000001','create-again-1'); raise exception 'FAIL second job on failed batch';
 exception when raise_exception then if sqlerrm not in ('batch_not_uploaded','analysis_job_exists') then raise; end if; end;
 created:=public.create_my_garment_batch('image/jpeg',1000,'new-batch-after-overlap');
 if created::text not like '%awaiting_upload%' then raise exception 'FAIL new batch %',created; end if;
end $$;
select set_config('request.jwt.claim.sub','b1400000-0000-4000-8000-000000000002',true);
do $$ begin
 if exists(select 1 from public.analysis_jobs where id in ('b1420000-0000-4000-8000-000000000001','b1420000-0000-4000-8000-000000000002'))
 then raise exception 'FAIL other user sees overlap job'; end if;
end $$;
reset role;
rollback;
