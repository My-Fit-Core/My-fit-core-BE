// 옷 겹침 반려(2026-12-02 사용자 결정, 이슈 #11).
// AI 서버가 판정한다. 옷 한 벌에서 다른 옷에 가려진 넓이가 그 옷 크기의 5% 이상이면 사진을 반려한다.
// 반려 결과: result_status(status)=failed, errors[0].code=GARMENTS_OVERLAP, 선택 필드 overlaps[].
// 백엔드는 overlaps를 검사해 작업에 저장하고, 사용자에게는 bbox·category·overlapped_by_count만 준다.
// occluded_ratio는 서버에만 저장한다. 사용자 응답에 넣지 않는다.
import { categorySet } from './taxonomy.js';

export const OVERLAP_ERROR = 'GARMENTS_OVERLAP';
export const MAX_OVERLAPS = 20;
const MAX_INDEX = 99;
const CATEGORIES = categorySet();

function object(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function unit(value) { return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1; }
function validBbox(value) {
  return Array.isArray(value) && value.length === 4 && value.every(unit) && value[0] < value[2] && value[1] < value[3];
}

// 반려 결과인지 본다. 작업의 error_code는 errors[0].code로 저장된다(apply_analysis_result).
export function isOverlapRejection(status, errors) {
  return status === 'failed' && Array.isArray(errors) && errors[0]?.code === OVERLAP_ERROR;
}

// overlaps 검사. 없음(undefined·null)은 []. 형식이 틀리면 null(→ 422).
// 결과는 다섯 키만 남긴 새 배열이다. 모르는 키는 버린다.
export function parseOverlaps(value) {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || value.length > MAX_OVERLAPS) return null;
  const indexes = new Set(); const parsed = [];
  for (const entry of value) {
    if (!object(entry) || !Number.isInteger(entry.index) || entry.index < 0 || entry.index > MAX_INDEX || indexes.has(entry.index) ||
        !validBbox(entry.bbox) || !CATEGORIES.has(entry.category) || !unit(entry.occluded_ratio) ||
        !Array.isArray(entry.overlapped_by) || entry.overlapped_by.length > MAX_OVERLAPS - 1 ||
        entry.overlapped_by.some(n => !Number.isInteger(n) || n === entry.index) ||
        new Set(entry.overlapped_by).size !== entry.overlapped_by.length) return null;
    indexes.add(entry.index);
    parsed.push({ index: entry.index, bbox: [...entry.bbox], category: entry.category,
      occluded_ratio: entry.occluded_ratio, overlapped_by: [...entry.overlapped_by] });
  }
  // overlapped_by는 목록에 있는 index만 가리킨다.
  if (parsed.some(entry => entry.overlapped_by.some(n => !indexes.has(n)))) return null;
  return parsed;
}

// 사용자 응답용 projection 검사(DB의 overlap_regions 열). 형식이 틀리면 null.
export function overlapRegionsDto(value) {
  if (value === null || value === undefined) return [];
  if (!Array.isArray(value) || value.length > MAX_OVERLAPS) return null;
  const regions = [];
  for (const region of value) {
    if (!object(region) || !validBbox(region.bbox) || !CATEGORIES.has(region.category) ||
        !Number.isInteger(region.overlapped_by_count) || region.overlapped_by_count < 0 ||
        region.overlapped_by_count > MAX_OVERLAPS - 1) return null;
    regions.push({ bbox: [...region.bbox], category: region.category, overlapped_by_count: region.overlapped_by_count });
  }
  return regions;
}
