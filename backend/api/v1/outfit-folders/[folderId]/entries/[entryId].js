import { createRoute } from '../../../../../lib/route.js';
import { folderEntriesResponse } from '../../../../../lib/folders.js';
export const createHandler = createRoute({ methods: ['DELETE'], run: folderEntriesResponse });
export default createHandler();
