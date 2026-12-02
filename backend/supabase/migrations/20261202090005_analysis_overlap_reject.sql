-- 2026-12-02 이슈 #11: 옷이 겹친 사진을 반려한다(사용자 결정).
-- 기준: 옷 한 벌에서 다른 옷에 가려진 넓이가 그 옷 크기의 5% 이상이면 반려한다. 여러 옷이 가린 넓이는 합친다.
-- 판정은 AI 서버가 한다. 백엔드는 반려 결과를 저장하고 전달한다.
-- 반려 결과: status=failed, errors[0].code=GARMENTS_OVERLAP, 누끼 없음, 선택 필드 overlaps[].
-- GARMENTS_OVERLAP은 재시도 대상이 아니다. retry_my_analysis_job의 재시도 허용 목록에 없으므로 그대로 둔다.
-- 기존 migration과 함수는 고치지 않는다. 새 열 두 개와 서버 전용 함수만 더한다.

-- 1. 겹친 영역 저장.
-- overlap_report: AI가 보낸 원본(index·bbox·category·occluded_ratio·overlapped_by). 서버 전용.
-- overlap_regions: 사용자에게 주는 projection(bbox·category·overlapped_by_count). 비율과 번호는 없다.
alter table public.analysis_jobs
 add column overlap_report jsonb check(overlap_report is null or jsonb_typeof(overlap_report)='array'),
 add column overlap_regions jsonb check(overlap_regions is null or jsonb_typeof(overlap_regions)='array');
grant select(overlap_regions) on public.analysis_jobs to authenticated;

-- 2. overlaps 검사와 projection. 틀리면 invalid_overlaps(22023 → 422).
-- 항목은 정확히 다섯 키다. index는 0~99이고 겹치지 않는다. bbox는 0~1 안의 [x_min,y_min,x_max,y_max]다.
-- category는 대분류 7종(lib/taxonomy.js)이다. overlapped_by는 목록 안의 다른 index만 가리킨다.
create function public.g14_overlap_regions(p_overlaps jsonb) returns jsonb
language plpgsql immutable set search_path='' as $$
declare e jsonb; idx integer; indexes integer[]:='{}'; result jsonb;
begin
 if jsonb_typeof(p_overlaps) is distinct from 'array' or jsonb_array_length(p_overlaps)>20
 then raise exception 'invalid_overlaps' using errcode='22023'; end if;
 for e in select value from jsonb_array_elements(p_overlaps) loop
  if jsonb_typeof(e) is distinct from 'object'
  or (select count(*) from jsonb_object_keys(e))<>5
  or exists(select 1 from jsonb_object_keys(e) k where k not in ('index','bbox','category','occluded_ratio','overlapped_by'))
  or jsonb_typeof(e->'index') is distinct from 'number' or (e->>'index')!~'^[0-9]{1,2}$'
  or coalesce(e->>'category','') not in ('outerwear','top','bottom','dress','shoes','bag','accessory')
  or jsonb_typeof(e->'occluded_ratio') is distinct from 'number' or (e->>'occluded_ratio')::numeric not between 0 and 1
  or jsonb_typeof(e->'bbox') is distinct from 'array' or jsonb_array_length(e->'bbox')<>4
  or exists(select 1 from jsonb_array_elements(e->'bbox') x where jsonb_typeof(x)<>'number' or (x#>>'{}')::numeric not between 0 and 1)
  or (e->'bbox'->>0)::numeric>=(e->'bbox'->>2)::numeric or (e->'bbox'->>1)::numeric>=(e->'bbox'->>3)::numeric
  or jsonb_typeof(e->'overlapped_by') is distinct from 'array' or jsonb_array_length(e->'overlapped_by')>19
  or exists(select 1 from jsonb_array_elements(e->'overlapped_by') x where jsonb_typeof(x)<>'number' or (x#>>'{}')!~'^[0-9]{1,2}$'
   or (x#>>'{}')::integer=(e->>'index')::integer)
  or (select count(distinct x#>>'{}') from jsonb_array_elements(e->'overlapped_by') x)<>jsonb_array_length(e->'overlapped_by')
  then raise exception 'invalid_overlaps' using errcode='22023'; end if;
  idx:=(e->>'index')::integer;
  if idx=any(indexes) then raise exception 'invalid_overlaps' using errcode='22023'; end if;
  indexes:=indexes||idx;
 end loop;
 if exists(select 1 from jsonb_array_elements(p_overlaps) e2, jsonb_array_elements(e2->'overlapped_by') x
  where not ((x#>>'{}')::integer=any(indexes))) then raise exception 'invalid_overlaps' using errcode='22023'; end if;
 select coalesce(jsonb_agg(jsonb_build_object('bbox',e3->'bbox','category',e3->>'category',
  'overlapped_by_count',jsonb_array_length(e3->'overlapped_by')) order by (e3->>'index')::integer),'[]'::jsonb)
 into result from jsonb_array_elements(p_overlaps) e3;
 return result;
end $$;

-- 3. 기존 worker 콜백(/internal/analysis-jobs/{jobId}/result)의 반려 결과 적용.
-- 기존 apply_analysis_result를 같은 트랜잭션에서 부른다. 처음 적용될 때만 겹친 영역을 저장한다.
-- 재전송(applied=false)은 저장한 영역을 바꾸지 않는다.
create function public.apply_analysis_overlap_result(
 p_event_id uuid,p_job_id uuid,p_attempt integer,p_lease_token uuid,p_payload_hash text,
 p_model_versions jsonb,p_errors jsonb,p_overlaps jsonb
) returns jsonb language plpgsql security definer set search_path='' as $$
declare regions jsonb; response jsonb;
begin
 if jsonb_typeof(p_errors) is distinct from 'array' or p_errors->0->>'code' is distinct from 'GARMENTS_OVERLAP'
 then raise exception 'invalid_callback' using errcode='22023'; end if;
 regions:=public.g14_overlap_regions(p_overlaps);
 response:=public.apply_analysis_result(p_event_id,p_job_id,p_attempt,p_lease_token,p_payload_hash,
  'failed',p_model_versions,'[]'::jsonb,p_errors);
 if (response->>'applied')::boolean then
  update public.analysis_jobs set overlap_report=p_overlaps,overlap_regions=regions
  where id=p_job_id and status='failed' and error_code='GARMENTS_OVERLAP';
 end if;
 return response;
end $$;

-- 4. AI 서버 v1 콜백(/internal/ai/analysis-result)의 반려 결과 적용.
-- 기존 apply_analysis_ai_result를 같은 트랜잭션에서 부른다(서버가 저장한 event_id·attempt·lease_token 사용).
create function public.apply_analysis_ai_overlap_result(
 p_ai_job_id uuid,p_payload_hash text,p_model_versions jsonb,p_errors jsonb,p_overlaps jsonb
) returns jsonb language plpgsql security definer set search_path='' as $$
declare regions jsonb; response jsonb;
begin
 if jsonb_typeof(p_errors) is distinct from 'array' or p_errors->0->>'code' is distinct from 'GARMENTS_OVERLAP'
 then raise exception 'invalid_callback' using errcode='22023'; end if;
 regions:=public.g14_overlap_regions(p_overlaps);
 response:=public.apply_analysis_ai_result(p_ai_job_id,p_payload_hash,'failed',p_model_versions,'[]'::jsonb,p_errors,null,'{}'::jsonb);
 if (response->>'applied')::boolean then
  update public.analysis_jobs set overlap_report=p_overlaps,overlap_regions=regions
  where id=(response->>'job_id')::uuid and status='failed' and error_code='GARMENTS_OVERLAP';
 end if;
 return response;
end $$;

revoke all on function public.g14_overlap_regions(jsonb),
 public.apply_analysis_overlap_result(uuid,uuid,integer,uuid,text,jsonb,jsonb,jsonb),
 public.apply_analysis_ai_overlap_result(uuid,text,jsonb,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.apply_analysis_overlap_result(uuid,uuid,integer,uuid,text,jsonb,jsonb,jsonb),
 public.apply_analysis_ai_overlap_result(uuid,text,jsonb,jsonb,jsonb) to service_role;
