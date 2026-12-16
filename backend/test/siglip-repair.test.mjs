import test from 'node:test';
import assert from 'node:assert/strict';
import { createHandler } from '../api/internal/siglip-repair.js';
import { tryAiFollow } from '../lib/ai-follow.js';

const key = 'test-only'.repeat(5);
const env = { SIGLIP_REPAIR_SECRET: key, SUPABASE_PUBLISHABLE_KEY: 'test-public',
  AI_SERVER_BASE_URL: 'https://ai.example.test', AI_SERVER_SECRET: 'test-ai',
  SUPABASE_URL: 'https://abcdefghijklmnopqrst.supabase.co', SUPABASE_SECRET_KEY: 'internal-test-key-for-supabase' };
const item = n => ({ id: 'item-' + n, asset_id: 'asset-' + n, object_id: 'obj-' + n, updated_at: '2026-12-16T09:15:00Z',
  object_key: 'private/photo' + n + '.jpg', content_type: 'image/jpeg', byte_size: 3 });
const ok = payload => Response.json(payload);
const embedding = Array(768).fill(0.02);
const image = () => new Response(new Uint8Array(3));
const vector = () => ok({ model_version: 'marqo-fashion-siglip', embedding });
const args = { p_post_id: 'test-post', p_idempotency_key: 'attempt-1234' };

test('따라입기 전에 빠진 특징값을 보충하고 최신 입력으로 AI를 호출한다', async () => {
  const order = [];
  let sent, stored, scope;
  const request = async (url, opts) => {
    const name = url.pathname.split('/').at(-1);
    order.push(name);
    switch (name) {
      case 'prepare_siglip_repair':
        scope = JSON.parse(opts.body);
        return ok({ repair: [item(1)] });
      case 'photo1.jpg': return image();
      case 'embed': return vector();
      case 'insert_missing_siglip': return ok(true);
      case 'prepare_follow': return ok({ revision: 'new',
        post_items: [{ item_id: 'post-item', category: 'top', embedding }],
        wardrobe: [{ item_id: 'my-item', category: 'top', embedding }] });
      case 'follow':
        sent = JSON.parse(opts.body);
        return ok({ matches: [{ post_item_id: 'p0', wardrobe_item_id: 'w0', similarity: 0.9 }], rate: 95, model_mismatch: false });
      case 'store_follow_result':
        stored = JSON.parse(opts.body);
        return ok({ stored: true });
      default: throw new Error('예상하지 않은 요청');
    }
  };
  await tryAiFollow('actor', args, { request, env });
  assert.deepEqual(scope, { p_actor_id: 'actor', ...args, p_scheduled: false });
  assert.deepEqual(order, ['prepare_siglip_repair', 'photo1.jpg', 'embed', 'insert_missing_siglip',
    'prepare_follow', 'follow', 'store_follow_result']);
  assert.doesNotMatch(JSON.stringify(sent), /private|actor|post-item|my-item/);
  assert.equal(stored.p_revision, 'new');
  assert.equal(stored.p_matches[0].garment_id, 'my-item');
});

test('복구 시간 초과와 사진 변경은 비교 입력을 다시 확인한다. 재시도 키는 복구를 생략한다', async () => {
  for (const mode of ['timeout', 'changed', 'replay']) {
    const calls = [];
    const request = async (url, opts) => {
      const name = url.pathname.split('/').at(-1);
      calls.push(name);
      if (name === 'prepare_siglip_repair') return ok(mode === 'replay' ? {} : { repair: [item(1)] });
      if (name === 'photo1.jpg') return image();
      if (name === 'embed' && mode === 'timeout') return new Promise((resolve, reject) => {
        const timer = setTimeout(() => resolve(vector()), 1000);
        opts.signal.addEventListener('abort', () => { clearTimeout(timer); reject(opts.signal.reason); });
      });
      if (name === 'embed') return vector();
      if (name === 'insert_missing_siglip') return ok(false);
      return ok({});
    };
    await tryAiFollow('actor', args, { request, env, repairTimeoutMs: 20 });
    if (mode === 'replay') assert.deepEqual(calls, ['prepare_siglip_repair']);
    else {
      assert.equal(calls.at(-1), 'prepare_follow');
      assert.equal(calls.includes('insert_missing_siglip'), mode === 'changed');
      assert.ok(!calls.includes('follow'));
    }
  }
});

async function scheduled(request, authorization, config = env, method = 'POST') {
  const res = { setHeader() {}, status(code) { this.code = code; return this; }, json(body) { this.body = body; } };
  await createHandler({ request, env: config })({ method, headers: { authorization } }, res);
  return res;
}

test('정기 복구는 전용 키와 POST 요청을 확인한 후 서버 DB를 조회한다', async () => {
  let count = 0;
  const request = async () => { count++; return ok({ repair: [] }); };
  for (const token of [undefined, 'Bearer bad', 'Bearer ' + 'z'.repeat(key.length), 'Bearer ' + env.AI_SERVER_SECRET]) {
    assert.equal((await scheduled(request, token)).code, 401);
  }
  assert.equal((await scheduled(request, 'Bearer ' + key, { ...env, SIGLIP_REPAIR_SECRET: '' })).code, 401);
  assert.equal((await scheduled(request, 'Bearer ' + key, env, 'GET')).code, 405);
  assert.equal(count, 0);
  const result = await scheduled(request, 'Bearer ' + key);
  assert.equal(count, 1);
  assert.deepEqual(result.body, { selected: 0, saved: 0, skipped: 0, failed: 0 });
});

test('정기 복구는 실패한 사진을 건너뛰고 집계만 반환한다', async () => {
  let scope, active = 0, max = 0;
  const request = async (url, opts) => {
    if (url.pathname.endsWith('/prepare_siglip_repair')) {
      scope = JSON.parse(opts.body);
      return ok({ repair: [1, 2, 3, 4, 5, 6].map(item) });
    }
    if (url.pathname.endsWith('/embed')) {
      active++;
      max = Math.max(max, active);
      await new Promise(resolve => setTimeout(resolve, 2));
      active--;
      return vector();
    }
    if (url.pathname.endsWith('/insert_missing_siglip')) return ok(JSON.parse(opts.body).p_id !== 'item-3');
    if (url.pathname.endsWith('photo2.jpg')) throw new Error('저장소 오류');
    return image();
  };
  const result = await scheduled(request, 'Bearer ' + key);
  assert.deepEqual(scope, { p_scheduled: true, p_actor_id: null, p_post_id: null, p_idempotency_key: null });
  assert.equal(max, 2);
  assert.equal(result.code, 503);
  assert.deepEqual(result.body, { selected: 6, saved: 4, skipped: 1, failed: 1 });
});
