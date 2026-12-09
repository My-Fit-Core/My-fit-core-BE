import { authenticatedUser } from './profile.js';
import { hasOnlyKeys, readJsonObject } from './json-body.js';
import { failure } from './errors.js';
import { invalid, broken, reply } from './r7-common.js';
export function validLinks(links) {
 if (!links || typeof links !== 'object' || Array.isArray(links) || !hasOnlyKeys(links,new Set(['instagram','blog','blogs','youtube']))) return false;
 if (Object.hasOwn(links,'blog') && Object.hasOwn(links,'blogs')) return false;
 for (const [key,value] of Object.entries(links)) {
  if (key === 'blogs') {
   if (!Array.isArray(value) || !value.every(url => typeof url === 'string' && validLinks({blog:url}))) return false;
   continue;
  }
  if (value === null) continue;
  if (typeof value !== 'string' || [...value].length > 300 || /[\s\\]/.test(value)) return false;
  let url;try { url = new URL(value); } catch { return false; }
  // URL 생성자가 빈 호스트나 빈 사용자 정보를 정규화하기 전에 DB 입력 형식도 확인한다.
  if (!/^https:\/\/[^/?#@]+(?:[/?#]|$)/i.test(value) ||
      url.protocol !== 'https:' || url.username || url.password || !url.hostname) return false;
  if (key === 'instagram' && !/^https:\/\/(www\.)?instagram\.com([/?#]|$)/i.test(value)) return false;
  if (key === 'youtube' && !/^https:\/\/((www\.|m\.)?youtube\.com|youtu\.be)([/?#]|$)/i.test(value)) return false;
 }
 return true;
}
export async function notificationSettingsResponse(req,d) {
 let args={};
 if(req.method==='PUT') {
  const parsed=readJsonObject(req);if(parsed.error)return failure(400,parsed.error,d.requestId);const b=parsed.data;
  const r=b.outfit_reminder;
  if(!hasOnlyKeys(b,new Set(['outfit_reminder','expected_version']))||!Number.isInteger(b.expected_version)||b.expected_version<1||
   !r||typeof r!=='object'||Array.isArray(r)||!hasOnlyKeys(r,new Set(['enabled','time']))||typeof r.enabled!=='boolean'||typeof r.time!=='string'||!/^([01]\d|2[0-3]):(00|15|30|45)$/.test(r.time))return invalid(d);
  args={p_enabled:r.enabled,p_time:r.time,p_version:b.expected_version};
 }
 const auth=await authenticatedUser(req,d);if(auth.error)return auth.error;
 const result=await auth.client.rpc('my_notification_settings',args);if(result.error)return result.error;
 const n=result.data;if(!n||!Number.isInteger(n.version)||n.version<1||typeof n.outfit_reminder?.enabled!=='boolean'||!/^([01]\d|2[0-3]):(00|15|30|45)$/.test(n.outfit_reminder?.time))return broken(d);
 return reply(d,{version:n.version,outfit_reminder:{enabled:n.outfit_reminder.enabled,time:n.outfit_reminder.time}});
}
