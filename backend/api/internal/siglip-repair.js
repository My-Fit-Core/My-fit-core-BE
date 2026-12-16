import { timingSafeEqual } from 'node:crypto';
import { aiServerEndpoint } from '../../lib/ai-recommend.js';
import { baseHeaders, failure } from '../../lib/errors.js';
import { createRoute } from '../../lib/route.js';
import { repairClaimedSiglip } from '../../lib/siglip-repair.js';
import { createInternalClient } from '../../lib/supabase-internal.js';

async function run(req, dependencies) {
  const { env, requestId } = dependencies;
  const key = env.SIGLIP_REPAIR_SECRET;
  const token = req.headers?.authorization;
  if (typeof key !== 'string' || key.length < 32 || typeof token !== 'string' ||
      Buffer.byteLength(token) !== Buffer.byteLength('Bearer ' + key) ||
      !timingSafeEqual(Buffer.from(token), Buffer.from('Bearer ' + key))) {
    return failure(401, 'AUTH_REQUIRED', requestId);
  }
  if (!aiServerEndpoint(env, 'v1/embed')) return failure(503, 'INTERNAL_INTEGRATION_NOT_CONFIGURED', requestId);
  const client = createInternalClient(dependencies);
  if (client.error) return client.error;
  const { data, error } = await client.prepareSiglip({
    p_scheduled: true, p_actor_id: null, p_post_id: null, p_idempotency_key: null,
  });
  if (error) return error;
  if (!Array.isArray(data?.repair) || data.repair.length > 6) return failure(500, 'INTERNAL_ERROR', requestId);
  const stats = await repairClaimedSiglip(data.repair, dependencies, 25000);
  return { status: stats.failed ? 503 : 200, headers: baseHeaders(requestId), body: stats };
}

export const createHandler = createRoute({ methods: ['POST'], run });
export default createHandler();
