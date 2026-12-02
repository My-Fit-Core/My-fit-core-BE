import { failure } from './errors.js';
import { authenticatedUser } from './profile.js';
import { projectAndSign } from './feed.js';
import { okId, invalid, broken, reply, page, cursorFor, at } from './r7-common.js';
// States are drawn only from this user's saves/likes. A second state read prevents a deleted
// post becoming a private placeholder and prevents privacy changes from leaking a projection.
export async function savedPostViews(auth, ids, d) {
 if (!ids.length) return { data: new Map() };
 const first = await auth.client.rpc('get_my_post_states', { p_post_ids: ids }); if (first.error) return first;
 const valid = rows => Array.isArray(rows) && rows.every(r => okId(r.post_id) && ['available','private'].includes(r.status) && ids.includes(r.post_id));
 if (!valid(first.data)) return { error: broken(d) };
 const projected = await projectAndSign(auth.user.id, first.data.filter(r => r.status === 'available').map(r => r.post_id), d);
 if (projected.error) return projected;
 const last = await auth.client.rpc('get_my_post_states', { p_post_ids: ids }); if (last.error) return last;
 if (!valid(last.data)) return { error: broken(d) };
 const full = new Map(projected.data.map(r => [r.id, r])); const result = new Map();
 for (const row of last.data) {
  if (row.status === 'private') result.set(row.post_id, { post_id: row.post_id, status: 'private' });
  else if (full.has(row.post_id)) result.set(row.post_id, { ...full.get(row.post_id), post_id: row.post_id, status: 'available' });
  // Newly public after the first read: retry instead of returning an incorrect private placeholder.
  else return { error: failure(409, 'FEED_CONFLICT', d.requestId, true) };
 }
 return { data: result };
}
export async function setPostSaveResponse(req, d) {
 const id = req.query?.postId; if (!okId(id)) return invalid(d);
 const auth = await authenticatedUser(req,d); if (auth.error) return auth.error;
 const result = await auth.client.rpc('set_my_post_save', { p_post_id: id.toLowerCase(), p_saved: req.method === 'PUT' });
 return result.error ?? reply(d,null,204);
}
async function archive(req,d,kind) {
 const parsed = page(req,kind); if (!parsed) return invalid(d);
 const auth = await authenticatedUser(req,d); if (auth.error) return auth.error;
 const result = await auth.client.rpc('get_my_archive', { p_kind:kind,p_at:parsed.cursor?.at ?? null,p_id:parsed.cursor?.id ?? null,p_limit:parsed.limit+1 });
 if (result.error) return result.error;
 if (!Array.isArray(result.data) || result.data.some(r => !okId(r.post_id) || !at(r.created_at))) return broken(d);
 const rows = result.data.slice(0,parsed.limit); const views = await savedPostViews(auth, rows.map(r => r.post_id),d); if (views.error) return views.error;
 return reply(d,{ items:rows.filter(r=>views.data.has(r.post_id)).map(r=>({ ...views.data.get(r.post_id), ...(kind==='saves'?{saved_at:r.created_at}:{}) })),
  next_cursor:result.data.length>parsed.limit?cursorFor(kind,rows.at(-1).post_id,rows.at(-1).created_at):null });
}
export const listSavedPostsResponse = (req,d) => archive(req,d,'saves');
export const listLikedPostsResponse = (req,d) => archive(req,d,'likes');
