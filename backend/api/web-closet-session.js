import { authenticatedUser } from '../lib/profile.js';
import { baseHeaders, failure } from '../lib/errors.js';
import { createRoute } from '../lib/route.js';

export const createHandler = createRoute({
  methods: ['GET'],
  async run(req, dependencies) {
    const auth = await authenticatedUser(req, dependencies);
    if (auth.error) return auth.error;
    if (auth.user.is_anonymous === true) return failure(401, 'AUTH_REQUIRED', dependencies.requestId);
    const profile = await auth.client.select('profiles', [
      ['select', 'onboarding_completed'], ['id', 'eq.' + auth.user.id]
    ]);
    if (profile.error) return profile.error;
    if (!profile.data?.[0]?.onboarding_completed) return failure(403, 'ONBOARDING_REQUIRED', dependencies.requestId);
    return { status: 200, headers: baseHeaders(dependencies.requestId), body: { id: auth.user.id } };
  }
});
export default createHandler();
