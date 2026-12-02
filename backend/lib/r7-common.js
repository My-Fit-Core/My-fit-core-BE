import { baseHeaders, failure } from './errors.js';
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const okId = x => typeof x === 'string' && UUID.test(x);
export const nullableId = x => x === null || okId(x);
export const invalid = d => failure(422, 'VALIDATION_ERROR', d.requestId);
export const broken = d => failure(500, 'INTERNAL_ERROR', d.requestId);
export const reply = (d, body, status = 200) => ({ status, headers: baseHeaders(d.requestId), body });
export const idem = req => { const v = req.headers?.['idempotency-key'] ?? req.headers?.['Idempotency-Key']; return typeof v === 'string' && /^[A-Za-z0-9._:-]{8,128}$/.test(v) ? v : null; };
export const at = x => typeof x === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?(?:Z|[+-]\d\d:\d\d)$/.test(x) && Number.isFinite(Date.parse(x));
export function page(req, kind, pathKeys = []) {
 const q = req.query ?? {}; if (Object.keys(q).some(k => !['limit','cursor',...pathKeys].includes(k))) return null;
 const limit = q.limit === undefined ? 20 : typeof q.limit === 'string' && /^\d+$/.test(q.limit) ? Number(q.limit) : NaN;
 if (!Number.isInteger(limit) || limit < 1 || limit > 50) return null;
 let cursor = null;
 if (q.cursor !== undefined) {
  if (typeof q.cursor !== 'string' || q.cursor.length > 1024 || !/^[\w-]+$/.test(q.cursor)) return null;
  try { cursor = JSON.parse(Buffer.from(q.cursor,'base64url').toString()); } catch { return null; }
  if (!cursor || Object.keys(cursor).length !== 3 || cursor.kind !== kind || !okId(cursor.id) || !at(cursor.at)) return null;
 }
 return { limit, cursor };
}
export const cursorFor = (kind, id, time) => Buffer.from(JSON.stringify({ kind, id, at: time })).toString('base64url');
