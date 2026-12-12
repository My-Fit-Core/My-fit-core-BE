import { createRoute } from '../../../../lib/route.js';
import { setPostSaveResponse } from '../../../../lib/post-saves.js';
export const createHandler = createRoute({ methods: ['PUT', 'DELETE'], run: setPostSaveResponse });
export default createHandler();
