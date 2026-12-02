import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { test } from 'node:test';
import dispatch from '../deploy/dispatch.js';

test('the Hobby entry point preserves route parameters, methods, CORS and callback bytes', async t => {
  const origin = 'https://frontend.example';
  const secret = 'test-hmac-key-for-deployment-routing-only';
  const id = '299b2f0e-0100-4000-8000-000000000001';
  const env = { CORS_ALLOWED_ORIGINS: origin, AI_CALLBACK_HMAC_SECRET: secret };
  for (const [key, value] of Object.entries(env)) {
    const previous = process.env[key];
    process.env[key] = value;
    t.after(() => { if (previous === undefined) delete process.env[key]; else process.env[key] = previous; });
  }
  const server = createServer(dispatch);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const get = (path, options) => fetch(`http://127.0.0.1:${server.address().port}${path}`, options);
  assert.equal((await get('/api/health', { method: 'HEAD' })).status, 200);
  assert.equal((await get('/api/unknown')).status, 404);
  const me = await get('/deploy/dispatch.js?__mafico_path=v1%2Fme', { headers: { Origin: origin } });
  assert.equal(me.status, 401);
  assert.equal(me.headers.get('access-control-allow-origin'), origin);
  const preflight = await get('/api/v1/outfit-folders', { method: 'OPTIONS', headers: { Origin: origin } });
  assert.equal(preflight.status, 204);
  assert.match(preflight.headers.get('access-control-allow-methods'), /POST/);
  assert.equal((await get('/api/v1/ootd/calendar?from=2026-11-01&to=2026-11-30')).status, 401);
  const patch = await get(`/api/v1/garments/${id}?garmentId=invalid`, { method: 'PATCH',
    headers: { 'content-type': 'application/json' }, body: JSON.stringify({ expected_version: 1, attributes: { name: 'coat' } }) });
  assert.equal(patch.status, 401); // Valid path and JSON reach authentication.
  for (const kind of ['analysis-jobs', 'mimic-jobs']) {
    const raw = '{  "invalid": true }\n';
    const timestamp = String(Math.floor(Date.now() / 1000));
    const domain = kind === 'mimic-jobs' ? 'mimic.v1.' : '';
    const signature = createHmac('sha256', secret).update(domain + timestamp + '.' + raw).digest('hex');
    const send = body => get(`/api/internal/${kind}/${id}/result`, { method: 'POST',
      headers: { 'x-worker-timestamp': timestamp, 'x-worker-signature': signature }, body });
    // Correct signature reaches payload validation. A byte change fails authentication.
    assert.equal((await send(raw)).status, 422);
    assert.equal((await send(raw.trim())).status, 401);
  }
});

test('the Hobby entry point routes the AI v1 analysis callback with raw bytes', async t => {
  const secret = 'test-ai-v1-key-for-deployment-routing-only';
  const previous = process.env.AI_CALLBACK_V1_SECRET;
  process.env.AI_CALLBACK_V1_SECRET = secret;
  t.after(() => { if (previous === undefined) delete process.env.AI_CALLBACK_V1_SECRET; else process.env.AI_CALLBACK_V1_SECRET = previous; });
  const server = createServer(dispatch);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const url = `http://127.0.0.1:${server.address().port}`;
  const raw = '{  "job_id": "not-a-uuid" }\n';
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signature = `sha256=${createHmac('sha256', secret).update(`${timestamp}.${raw}`).digest('hex')}`;
  const send = (path, body) => fetch(`${url}${path}`, { method: 'POST',
    headers: { 'content-type': 'application/json', 'x-ai-timestamp': timestamp, 'x-ai-signature': signature }, body });
  // Correct signature over the exact bytes reaches payload validation. A byte change fails authentication.
  assert.equal((await send('/api/internal/ai/analysis-result', raw)).status, 422);
  assert.equal((await send('/api/internal/ai/analysis-result', raw.trim())).status, 401);
  assert.equal((await send('/deploy/dispatch.js?__mafico_path=internal%2Fai%2Fanalysis-result', raw)).status, 422);
  assert.equal((await fetch(`${url}/api/internal/ai/analysis-result`)).status, 405);
});
