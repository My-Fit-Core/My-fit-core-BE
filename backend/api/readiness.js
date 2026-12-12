import { readOnly } from '../lib/http.js';

export default function handler(req, res) {
  return readOnly(req, res, {
    ready: false,
    code: 'PRODUCT_BACKEND_NOT_READY',
    dependencies: {
      supabase: 'not_integrated',
      // The BFF accepts Supabase user JWTs without depending on an email/provider.
      // Provider configuration and a real OAuth round trip still need verification.
      kakaoAuth: 'jwt_supported_oauth_unverified',
      weather: 'not_integrated',
      aiWorker: 'not_integrated'
    }
  }, 503);
}
