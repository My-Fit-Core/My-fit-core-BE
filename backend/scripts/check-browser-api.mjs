// Run before login, from backend: node scripts/check-browser-api.mjs <api-origin> <app-origin>
const [api, origin] = process.argv.slice(2);
function validOrigin(value) {
  try {
    const url = new URL(value);
    return url.origin === value && (url.protocol === 'https:' ||
      (url.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)));
  } catch {
    return false;
  }
}
if (!validOrigin(api) || !validOrigin(origin)) {
  console.error('Provide API and web app origins (HTTPS or local HTTP).');
  process.exit(2);
}

const paths = [
  ['/api/v1/me', 'GET', ['authorization']],
  ['/api/v1/outfit-folders', 'POST', ['authorization', 'content-type', 'idempotency-key']],
  ['/api/v1/me/notification-settings', 'PUT', ['authorization', 'content-type']]
];
for (const [path, method, headers] of paths) {
  try {
    const options = { redirect: 'error', signal: AbortSignal.timeout(8000) };
    const preflight = await fetch(new URL(path, api), { ...options, method: 'OPTIONS', headers: {
      Origin: origin, 'Access-Control-Request-Method': method,
      'Access-Control-Request-Headers': headers.join(', ')
    } });
    const allowed = key => (preflight.headers.get(key) ?? '').toLowerCase().split(',').map(v => v.trim());
    const cors = preflight.status === 204 && preflight.headers.get('access-control-allow-origin') === origin &&
      allowed('access-control-allow-methods').includes(method.toLowerCase()) &&
      headers.every(h => allowed('access-control-allow-headers').includes(h));
    const response = await fetch(new URL(path, api), { method: 'GET', headers: { Origin: origin },
      redirect: 'error', signal: AbortSignal.timeout(8000) });
    const body = await response.json();
    const ok = cors && response.status === 401 && typeof body?.error?.code === 'string' &&
      response.headers.get('access-control-allow-origin') === origin;
    console.log(JSON.stringify({ path, preflight: preflight.status, cors, anonymous_get: response.status, ok }));
    if (!ok) process.exitCode = 1;
  } catch {
    console.error(JSON.stringify({ path, ok: false, error: 'NETWORK_REDIRECT_OR_INVALID_RESPONSE' }));
    process.exitCode = 1;
  }
}
