import { createRoute } from '../../../lib/route.js';
import { notificationSettingsResponse } from '../../../lib/settings.js';
export const createHandler = createRoute({ methods: ['GET','PUT'], run: notificationSettingsResponse });
export default createHandler();
