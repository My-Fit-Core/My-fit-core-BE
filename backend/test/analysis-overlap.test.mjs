// 겹침 반려(2026-12-02 이슈 #11): 두 콜백 경로, 작업 조회 projection, 재시도 거절.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { createHandler as legacyHandler } from '../api/internal/analysis-jobs/[jobId]/result.js';
import { createHandler as v1Handler } from '../api/internal/ai/analysis-result.js';
import { createHandler as getJobHandler } from '../api/v1/analysis-jobs/[jobId].js';
import { createHandler as retryJobHandler } from '../api/v1/analysis-jobs/[jobId]/retry.js';
import { parseOverlaps, overlapRegionsDto } from '../lib/analysis-overlaps.js';

const requestId = '11111111-1111-4111-8111-111111111111';
const userId = '22222222-2222-4222-8222-222222222222';
const batchId = '33333333-3333-4333-8333-333333333333';
const jobId = '44444444-4444-4444-8444-444444444444';
const eventId = '55555555-5555-4555-8555-555555555555';
const lease = '66666666-6666-4666-8666-666666666666';
const aiJobId = '88888888-8888-4888-8888-888888888888';
const legacySecret = 'fixture-hmac-secret-that-is-at-least-32-bytes';
const v1Secret = 'fixture-ai-callback-v1-secret-at-least-32-bytes';
const service = 'fixture-server-secret-key-long-enough';
const timestamp = '1790823600';
const env = { SUPABASE_URL: 'https://abcdefghijklmnopqrst.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'publishable-test',
  SUPABASE_SECRET_KEY: service, AI_CALLBACK_HMAC_SECRET: legacySecret, AI_CALLBACK_V1_SECRET: v1Secret };
const now = () => new Date(Number(timestamp) * 1000);

const overlaps = () => [
  { index: 0, bbox: [0.18, 0.12, 0.62, 0.58], category: 'top', occluded_ratio: 0.12, overlapped_by: [1] },
  { index: 1, bbox: [0.42, 0.2, 0.86, 0.74], category: 'outerwear', occluded_ratio: 0, overlapped_by: [] }
];
const overlapError = { code: 'GARMENTS_OVERLAP', message: '옷이 겹쳤습니다.', client_item_key: null };
const malformed = [
  ['not an array', { a: 1 }],
  ['too many entries', Array.from({ length: 21 }, (_, i) => ({ index: i, bbox: [0.1, 0.1, 0.2, 0.2], category: 'top', occluded_ratio: 0, overlapped_by: [] }))],
  ['bbox out of range', [{ ...overlaps()[0], bbox: [0.1, 0.1, 1.2, 0.5], overlapped_by: [] }]],
  ['bbox not ordered', [{ ...overlaps()[0], bbox: [0.6, 0.1, 0.2, 0.5], overlapped_by: [] }]],
  ['ratio above 1', [{ ...overlaps()[0], occluded_ratio: 1.5, overlapped_by: [] }]],
  ['ratio not a number', [{ ...overlaps()[0], occluded_ratio: '0.1', overlapped_by: [] }]],
  ['category outside seven', [{ ...overlaps()[0], category: 'other', overlapped_by: [] }]],
  ['duplicate index', [overlaps()[0], { ...overlaps()[1], index: 0, overlapped_by: [] }]],
  ['overlapped_by unknown index', [{ ...overlaps()[0], overlapped_by: [7] }]],
  ['overlapped_by self', [{ ...overlaps()[0], overlapped_by: [0] }]],
  ['overlapped_by duplicate', [overlaps()[0], { ...overlaps()[1], overlapped_by: [0, 0] }]],
  ['index not integer', [{ ...overlaps()[0], index: 0.5, overlapped_by: [] }]]
];

function response(status, body, headers = {}) { return { status, headers: { get: name => headers[name.toLowerCase()] ?? null },
  async json() { if (body === undefined) throw Error('no body'); return body; } }; }
function capture() {
  const result = { headers: {}, statusCode: 200 };
  const res = { setHeader(k, v) { result.headers[k] = v; }, status(v) { result.statusCode = v; return this; },
    json(v) { result.body = v; return result; }, end() { return result; } };
  return { result, res };
}
const rpcName = url => new URL(url).pathname.split('/').pop();
const noNetwork = async url => assert.fail(`network ${url}`);

// ---- 기존 worker 콜백 ----
function legacyPayload(overrides = {}) {
  return { event_id: eventId, attempt: 1, status: 'failed', model_versions: { attributes: 'fixture-v1' }, items: [],
    errors: [overlapError], job_id: jobId, lease_token: lease, overlaps: overlaps(), ...overrides };
}
function invokeLegacy(value, request) {
  const raw = Buffer.from(JSON.stringify(value));
  const sig = createHmac('sha256', legacySecret).update(timestamp).update('.').update(raw).digest('hex');
  const { result, res } = capture();
  const req = { method: 'POST', query: { jobId }, headers: { 'x-worker-timestamp': timestamp, 'x-worker-signature': sig } };
  return legacyHandler({ env, request, rawBody: raw, createRequestId: () => requestId, now })(req, res);
}
function legacyStub(calls, { replayed = false } = {}) {
  return async (url, options) => {
    const value = String(url); calls.push({ url: value, body: options?.body ? JSON.parse(options.body) : null });
    if (value.endsWith('/rpc/inspect_analysis_callback')) return response(200, replayed ? { replayed: true, response: { applied: true } }
      : { replayed: false, job: { id: jobId, user_id: userId, batch_id: batchId, status: 'running', attempt: 1, lease_token: lease,
        lease_expires_at: '2026-10-01T03:10:00.000Z' } });
    if (value.endsWith('/rpc/apply_analysis_overlap_result') || value.endsWith('/rpc/apply_analysis_result')) {
      return response(200, { job_id: jobId, event_id: eventId, applied: true });
    }
    assert.fail(`unexpected ${value}`);
  };
}

test('legacy callback: overlap rejection stores regions through the overlap RPC only', async () => {
  const calls = []; const result = await invokeLegacy(legacyPayload(), legacyStub(calls));
  assert.equal(result.statusCode, 200); assert.deepEqual(result.body, { job_id: jobId, event_id: eventId, applied: true });
  assert.deepEqual(calls.map(call => rpcName(call.url)), ['inspect_analysis_callback', 'apply_analysis_overlap_result']);
  const args = calls[1].body;
  assert.deepEqual(args.p_overlaps, overlaps()); assert.deepEqual(args.p_errors, [overlapError]);
  assert.equal(args.p_lease_token, lease); assert.equal(Object.hasOwn(args, 'p_items'), false);
  assert.equal(Object.hasOwn(args, 'p_status'), false);
});

test('legacy callback: malformed overlaps are 422 before any network call', async () => {
  for (const [name, value] of malformed) {
    const result = await invokeLegacy(legacyPayload({ overlaps: value }), noNetwork);
    assert.equal(result.statusCode, 422, name);
  }
});

test('legacy callback: overlaps absent, replay, and unrelated keys keep the old behavior', async () => {
  const absent = legacyPayload(); delete absent.overlaps;
  let calls = []; let result = await invokeLegacy(absent, legacyStub(calls));
  assert.equal(result.statusCode, 200); assert.equal(rpcName(calls[1].url), 'apply_analysis_result');
  assert.equal(calls[1].body.p_status, 'failed'); assert.equal(calls[1].body.p_errors[0].code, 'GARMENTS_OVERLAP');
  calls = []; result = await invokeLegacy(legacyPayload({ overlaps: [] }), legacyStub(calls));
  assert.equal(result.statusCode, 200); assert.equal(rpcName(calls[1].url), 'apply_analysis_result');
  calls = []; result = await invokeLegacy(legacyPayload(), legacyStub(calls, { replayed: true }));
  assert.equal(result.statusCode, 200); assert.equal(result.body.applied, false);
  assert.deepEqual(calls.map(call => rpcName(call.url)), ['inspect_analysis_callback']);
  // overlaps 외의 모르는 키는 여전히 422다.
  result = await invokeLegacy({ ...legacyPayload(), warnings: [] }, noNetwork); assert.equal(result.statusCode, 422);
  // 반려가 아닌 결과의 overlaps는 검사만 하고 저장하지 않는다.
  calls = []; result = await invokeLegacy(legacyPayload({ errors: [{ code: 'MODEL_UNAVAILABLE', message: 'x', client_item_key: null }] }), legacyStub(calls));
  assert.equal(result.statusCode, 200); assert.equal(rpcName(calls[1].url), 'apply_analysis_result');
});

// ---- AI 서버 v1 콜백 ----
function v1Payload(overrides = {}) {
  return { job_id: aiJobId, result_status: 'failed', model_version: 'fashion-clip-vitb32+deepfashion2-yolov8s-seg',
    embedding_model: null, items: [], errors: [overlapError], overlaps: overlaps(), ...overrides };
}
function invokeV1(value, request) {
  const raw = Buffer.from(JSON.stringify(value));
  const sig = `sha256=${createHmac('sha256', v1Secret).update(`${timestamp}.`).update(raw).digest('hex')}`;
  const { result, res } = capture();
  const req = { method: 'POST', query: {}, headers: { 'x-ai-timestamp': timestamp, 'x-ai-signature': sig } };
  return v1Handler({ env, request, rawBody: raw, createRequestId: () => requestId, now })(req, res);
}
const dispatchRow = { ai_job_id: aiJobId, job_id: jobId, user_id: userId, batch_id: batchId, attempt: 1, lease_token: lease, event_id: eventId,
  status: 'accepted', items: [0, 1, 2, 3, 4, 5].map(n => ({ client_item_key: `item-${n}`, item_index: n, object_key: `${userId}/${batchId}/cutouts/item-${n}.png` })) };
function v1Stub(calls, { replayed = false } = {}) {
  return async (url, options) => {
    const value = String(url); calls.push({ url: value, body: options?.body ? JSON.parse(options.body) : null });
    if (value.endsWith('/rpc/get_analysis_ai_dispatch')) return response(200, dispatchRow);
    if (value.endsWith('/rpc/inspect_analysis_callback')) return response(200, replayed ? { replayed: true, response: { applied: true } }
      : { replayed: false, job: { id: jobId, user_id: userId, batch_id: batchId, status: 'running', attempt: 1, lease_token: lease,
        lease_expires_at: '2026-10-01T03:10:00.000Z' } });
    if (value.endsWith('/rpc/apply_analysis_ai_overlap_result') || value.endsWith('/rpc/apply_analysis_ai_result')) {
      return response(200, { job_id: jobId, event_id: eventId, applied: true, ai_job_id: aiJobId });
    }
    assert.fail(`unexpected ${value}`);
  };
}

test('AI v1 callback: overlap rejection stores regions through the overlap RPC only', async () => {
  const calls = []; const result = await invokeV1(v1Payload(), v1Stub(calls));
  assert.equal(result.statusCode, 200); assert.deepEqual(result.body, { job_id: aiJobId, applied: true });
  assert.deepEqual(calls.map(call => rpcName(call.url)), ['get_analysis_ai_dispatch', 'inspect_analysis_callback', 'apply_analysis_ai_overlap_result']);
  const args = calls[2].body;
  assert.equal(args.p_ai_job_id, aiJobId); assert.deepEqual(args.p_overlaps, overlaps());
  assert.equal(args.p_errors[0].code, 'GARMENTS_OVERLAP'); assert.match(args.p_payload_hash, /^[0-9a-f]{64}$/);
  assert.deepEqual(args.p_model_versions, { model: 'fashion-clip-vitb32+deepfashion2-yolov8s-seg' });
});

test('AI v1 callback: malformed overlaps are 422 before any network call', async () => {
  for (const [name, value] of malformed) {
    const result = await invokeV1(v1Payload({ overlaps: value }), noNetwork);
    assert.equal(result.statusCode, 422, name);
  }
});

test('AI v1 callback: overlaps absent, empty, replay, and non-rejection results', async () => {
  const absent = v1Payload(); delete absent.overlaps;
  let calls = []; let result = await invokeV1(absent, v1Stub(calls));
  assert.equal(result.statusCode, 200); assert.equal(rpcName(calls[2].url), 'apply_analysis_ai_result');
  assert.equal(calls[2].body.p_status, 'failed'); assert.deepEqual(calls[2].body.p_items, []);
  calls = []; result = await invokeV1(v1Payload({ overlaps: null }), v1Stub(calls));
  assert.equal(result.statusCode, 200); assert.equal(rpcName(calls[2].url), 'apply_analysis_ai_result');
  calls = []; result = await invokeV1(v1Payload(), v1Stub(calls, { replayed: true }));
  assert.equal(result.statusCode, 200); assert.equal(result.body.applied, false);
  assert.deepEqual(calls.map(call => rpcName(call.url)), ['get_analysis_ai_dispatch', 'inspect_analysis_callback']);
  calls = []; result = await invokeV1(v1Payload({ errors: [{ code: 'NO_GARMENT_DETECTED', message: 'x' }] }), v1Stub(calls));
  assert.equal(result.statusCode, 200); assert.equal(rpcName(calls[2].url), 'apply_analysis_ai_result');
  // 반려인데 누끼 항목이 있으면 기존 규칙(failed는 항목 0개)대로 422다.
  result = await invokeV1(v1Payload({ items: [{ client_item_key: 'item-0' }] }), noNetwork); assert.equal(result.statusCode, 422);
});

// ---- 작업 조회와 재시도 ----
const createdAt = '2026-10-01T01:02:03.123456+00:00';
const updatedAt = '2026-10-01T02:03:04.123456+00:00';
function job(overrides = {}) { return { id: jobId, batch_id: batchId, status: 'failed', attempt: 1, max_attempts: 3, stage: null,
  progress: 100, error_code: 'GARMENTS_OVERLAP', created_at: createdAt, updated_at: updatedAt, ...overrides }; }
const regions = [{ bbox: [0.18, 0.12, 0.62, 0.58], category: 'top', overlapped_by_count: 1 },
  { bbox: [0.42, 0.2, 0.86, 0.74], category: 'outerwear', overlapped_by_count: 0 }];
function invokeUser(handler, { method = 'GET', query = { jobId }, headers = {}, request }) {
  const { result, res } = capture();
  const req = { method, query, headers: { authorization: 'Bearer header.payload.signature', ...headers } };
  return handler({ env: { SUPABASE_URL: env.SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY: env.SUPABASE_PUBLISHABLE_KEY }, request,
    createRequestId: () => requestId, now: () => new Date('2026-10-01T03:00:00.000Z') })(req, res);
}
function userStub(calls, { row = job(), stored = regions } = {}) {
  return async url => {
    const value = new URL(String(url)); calls.push(value);
    if (value.pathname === '/auth/v1/user') return response(200, { id: userId });
    if (value.pathname === '/rest/v1/analysis_jobs' && value.searchParams.get('select') === 'overlap_regions') {
      return response(200, row ? [{ overlap_regions: stored }] : []);
    }
    if (value.pathname === '/rest/v1/analysis_jobs') return response(200, row ? [row] : []);
    assert.fail(`unexpected ${value}`);
  };
}

test('job GET: overlap rejection shows the code, no retry, and only the safe region projection', async () => {
  const calls = []; const result = await invokeUser(getJobHandler, { request: userStub(calls) });
  assert.equal(result.statusCode, 200); assert.equal(result.body.status, 'failed'); assert.equal(result.body.retryable, false);
  assert.equal(result.body.error.code, 'GARMENTS_OVERLAP'); assert.equal(result.body.error.retryable, false);
  assert.deepEqual(result.body.overlap_regions, regions);
  const text = JSON.stringify(result.body);
  for (const hidden of ['occluded', 'ratio', 'overlapped_by"', 'index', 'overlap_report', userId]) assert.equal(text.includes(hidden), false, hidden);
  const regionRead = calls.find(url => url.searchParams.get('select') === 'overlap_regions');
  assert.equal(regionRead.searchParams.get('user_id'), `eq.${userId}`); assert.equal(regionRead.searchParams.get('id'), `eq.${jobId}`);
  // 영역을 아직 저장하지 않은 반려(overlaps 없음)는 빈 배열이다.
  const empty = await invokeUser(getJobHandler, { request: userStub([], { stored: null }) });
  assert.deepEqual(empty.body.overlap_regions, []);
  // 저장값이 projection 모양이 아니면(비율이 섞인 경우 포함) 500이다.
  const leaked = await invokeUser(getJobHandler, { request: userStub([], { stored: [{ ...regions[0], bbox: [2, 0, 3, 1] }] }) });
  assert.equal(leaked.statusCode, 500);
});

test('job GET: other failures and other users never read overlap regions', async () => {
  let calls = []; let result = await invokeUser(getJobHandler, { request: userStub(calls, { row: job({ error_code: 'NO_GARMENT_DETECTED' }) }) });
  assert.equal(result.statusCode, 200); assert.equal(result.body.error.code, 'ANALYSIS_FAILED');
  assert.equal(Object.hasOwn(result.body, 'overlap_regions'), false);
  assert.equal(calls.some(url => url.searchParams.get('select') === 'overlap_regions'), false);
  // 다른 사용자: user_id 필터와 RLS로 행이 없다 → 404, 영역 조회도 하지 않는다.
  calls = []; result = await invokeUser(getJobHandler, { request: userStub(calls, { row: null }) });
  assert.equal(result.statusCode, 404);
  assert.equal(calls.some(url => url.searchParams.get('select') === 'overlap_regions'), false);
});

test('retry of an overlap rejection is refused with the existing 409 conflict', async () => {
  const result = await invokeUser(retryJobHandler, { method: 'POST', headers: { 'idempotency-key': 'retry-overlap-1' },
    request: async url => String(url).includes('/auth/v1/user') ? response(200, { id: userId })
      : response(400, { code: 'P0001', message: 'job_not_retryable' }) });
  assert.equal(result.statusCode, 409); assert.equal(result.body.error.code, 'ANALYSIS_CONFLICT');
});

test('overlap parser and projection validators', () => {
  assert.deepEqual(parseOverlaps(undefined), []); assert.deepEqual(parseOverlaps(null), []);
  assert.deepEqual(parseOverlaps([{ ...overlaps()[0], extra: 1, overlapped_by: [] }])[0],
    { index: 0, bbox: [0.18, 0.12, 0.62, 0.58], category: 'top', occluded_ratio: 0.12, overlapped_by: [] });
  assert.equal(parseOverlaps([{ ...overlaps()[0], occluded_ratio: Number.NaN, overlapped_by: [] }]), null);
  assert.deepEqual(overlapRegionsDto(null), []);
  assert.equal(overlapRegionsDto([{ ...regions[0], overlapped_by_count: -1 }]), null);
});
