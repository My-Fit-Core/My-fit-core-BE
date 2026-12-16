import { aiServerEndpoint } from './ai-recommend.js';
import { createInternalClient } from './supabase-internal.js';

const SIGLIP_DIM = 768;
export function validSiglip(vector) {
  return Array.isArray(vector) && vector.length === SIGLIP_DIM &&
    vector.every(n => Number.isFinite(n) && Math.abs(n) <= 1) && vector.some(n => n !== 0);
}

async function repairOne(row, client, url, request, secret, signal) {
  const size = Number(row.byte_size);
  if (!Number.isSafeInteger(size) || size < 1 || size > 20971520 ||
      !['image/png', 'image/jpeg'].includes(row.content_type)) return;
  const { data } = await client.readStoragePrefix(row.object_key, size + 1);
  if (data?.bytes.length !== size || (data.status === 206 && data.contentRange !== `bytes 0-${size - 1}/${size}`)) return;
  const body = new FormData();
  body.append('file', new Blob([data.bytes], { type: row.content_type }),
    row.content_type === 'image/png' ? 'item.png' : 'item.jpg');
  const response = await request(url, { method: 'POST', redirect: 'error', signal, body,
    headers: { 'X-AI-Server-Secret': secret } });
  if (!response.ok) return;
  const result = await response.json();
  if (result?.model_version !== 'marqo-fashion-siglip' || !validSiglip(result.embedding)) return;
  const saved = await client.insertSiglip({ p_id: row.id, p_asset_id: row.asset_id, p_object_id: row.object_id,
    p_updated_at: row.updated_at, p_embedding: result.embedding });
  // 동시 요청이 먼저 저장했거나 파일이 바뀌면 DB가 덮어쓰지 않는다.
  return saved.data === true ? 'saved' : saved.data === false ? 'skipped' : 'failed';
}

// 정기 작업에서는 동시에 두 장만 전송한다. 한 장이 실패해도 나머지는 처리한다.
export async function repairClaimedSiglip(rows, dependencies, timeoutMs) {
  const { env, request = fetch, aiRequest = request } = dependencies;
  const url = aiServerEndpoint(env, 'v1/embed');
  const signal = AbortSignal.timeout(timeoutMs);
  const client = createInternalClient({ ...dependencies, operationSignal: signal });
  const stats = { selected: rows.length, saved: 0, skipped: 0, failed: rows.length };
  if (!url || client.error) return stats;
  for (let i = 0; i < rows.length && !signal.aborted; i += 2) {
    const results = await Promise.allSettled(rows.slice(i, i + 2)
      .map(row => repairOne(row, client, url, aiRequest, env.AI_SERVER_SECRET, signal)));
    for (const { value } of results) {
      if (value === 'saved' || value === 'skipped') {
        stats[value]++;
        stats.failed--;
      }
    }
  }
  return stats;
}

// 확정한 옷만 확인한다. 사진 조회부터 저장까지 한 번의 제한 시간을 적용한다.
// AI가 응답하지 않아도 등록은 유지한다. 같은 키로 등록을 재시도하면 누락분만 다시 확인한다.
export async function repairMissingSiglip(actor, ids, dependencies) {
  const { env, request = fetch, aiRequest = request, repairTimeoutMs = 3500 } = dependencies;
  const url = aiServerEndpoint(env, 'v1/embed');
  if (!url) return;
  const signal = AbortSignal.timeout(repairTimeoutMs);
  const client = createInternalClient({ ...dependencies, operationSignal: signal });
  if (client.error) return;
  const { data } = await client.missingSiglip({ p_actor_id: actor, p_ids: ids });
  if (!Array.isArray(data)) return;
  await Promise.allSettled(data.filter(row => ids.includes(row?.id)).slice(0, 6)
    .map(row => repairOne(row, client, url, aiRequest, env.AI_SERVER_SECRET, signal)));
}
