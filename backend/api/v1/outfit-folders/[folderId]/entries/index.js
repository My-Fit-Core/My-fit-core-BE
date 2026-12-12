import { createRoute } from '../../../../../lib/route.js';
import { folderEntriesResponse } from '../../../../../lib/folders.js';
export const createHandler = createRoute({ methods: ['GET', 'POST'], run: folderEntriesResponse });
export default createHandler();
