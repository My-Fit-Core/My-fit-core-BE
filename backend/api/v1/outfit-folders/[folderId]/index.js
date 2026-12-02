import { createRoute } from '../../../../lib/route.js';
import { foldersResponse } from '../../../../lib/folders.js';
export const createHandler = createRoute({ methods: ['GET', 'PATCH', 'DELETE'], run: foldersResponse });
export default createHandler();
