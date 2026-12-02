import { createRoute } from '../../../lib/route.js';
import { listSavedPostsResponse } from '../../../lib/post-saves.js';
export const createHandler = createRoute({ methods: ['GET'], run: listSavedPostsResponse });
export default createHandler();
