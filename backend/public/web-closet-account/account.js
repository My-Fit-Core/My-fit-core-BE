import { openRegistration } from './registration.js';
const el = id => document.getElementById(id);
const path = '/web-closet-account/';
const categories = {top:'상의',bottom:'하의',outerwear:'아우터',shoes:'신발',bag:'가방',accessory:'액세서리'};
const selected = new Map();
let auth, storageOrigin, owner, draft, garmentCursor, postCursor;

function message(text) { el('status').textContent = text; }
function draftKey() { return 'mafico-private-collage-' + owner; }
function remember() { sessionStorage.setItem(draftKey(), JSON.stringify(draft)); }
function action(id, run) {
  el(id).onclick = async () => {
    const button = el(id);
    button.disabled = true;
    try { await run(); }
    catch (error) { message(error.message || '연결을 확인한 뒤 다시 시도하세요.'); }
    finally { button.disabled = false; }
  };
}
async function api(route, method = 'GET', body, key) {
  const {data, error} = await auth.getSession();
  if (error || !data.session || data.session.user.id !== owner) throw Error('계정이 바뀌었습니다. 페이지를 다시 여세요.');
  const headers = {Authorization:'Bearer ' + data.session.access_token};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (key) headers['Idempotency-Key'] = key;
  const resp = await fetch('/api/v1' + route, {method, headers, body:JSON.stringify(body), cache:'no-store'});
  if (!resp.ok) {
    const detail = await resp.json().catch(()=>null);
    const failure = Error('요청을 완료하지 못했습니다 (' + resp.status + '). 다시 시도하세요.');
    failure.code = detail?.error?.code;
    throw failure;
  }
  return resp.status === 204 ? null : resp.json();
}
function storageUrl(value) {
  const url = new URL(value);
  if (url.origin !== storageOrigin || !url.pathname.startsWith('/storage/v1/object/')) throw Error('사진 주소를 확인할 수 없습니다.');
  return url.href;
}
function photo(url, alt) {
  const img = new Image();
  img.alt = alt;
  img.referrerPolicy = 'no-referrer';
  img.src = storageUrl(url);
  return img;
}
function paintDraft() {
  el('review').hidden = el('saveDraft').hidden = !draft;
  if (draft) el('cover').src = draft.png;
  else el('cover').removeAttribute('src');
  const locked = !!draft?.started;
  for (const tile of el('clothes').querySelectorAll('button')) tile.disabled = locked || !tile.dataset.image;
  el('preview').disabled = locked;
  el('style').disabled = locked;
}
function discardPreview() {
  if (draft?.started) return;
  draft = null;
  sessionStorage.removeItem(draftKey());
  paintDraft();
}
async function garments() {
  const page = await api('/garments?limit=24' + (garmentCursor ? '&cursor='+encodeURIComponent(garmentCursor) : ''));
  if (!garmentCursor) el('clothes').replaceChildren();
  for (const item of page.items) {
    const tile = document.createElement('button');
    const label = item.attributes.name || item.attributes.subcategory || categories[item.attributes.category] || '옷';
    const image = item.image?.url;
    if (draft?.ids.includes(item.id)) selected.set(item.id,item);
    tile.setAttribute('aria-pressed', String(selected.has(item.id)));
    if (image) { tile.dataset.image = 'yes'; tile.append(photo(image,label)); }
    const name = document.createElement('span'); name.textContent = image ? label : label+' · 사진 없음'; tile.append(name);
    tile.onclick = () => {
      if (draft?.started) return;
      if (selected.has(item.id)) selected.delete(item.id);
      else if (selected.size < 4) selected.set(item.id,item);
      else { message('최대 네 벌을 선택할 수 있습니다.'); return; }
      tile.setAttribute('aria-pressed',String(selected.has(item.id)));
      discardPreview(); message(selected.size+'벌 선택');
    };
    el('clothes').append(tile);
  }
  if (!el('clothes').childElementCount) el('clothes').textContent='아직 이 계정에 등록한 옷이 없습니다.';
  garmentCursor = page.next_cursor; el('more').hidden = !garmentCursor;
  paintDraft();
}
async function posts() {
  const page = await api('/me/posts?limit=20'+(postCursor?'&cursor='+encodeURIComponent(postCursor):''));
  if (!postCursor) el('posts').replaceChildren();
  for (const post of page.items.filter(p => p.visibility === 'private')) {
    const tag = document.createElement('figure');
    if (post.media[0]?.url) tag.append(photo(post.media[0].url,'비공개 콜라주'));
    const legend = document.createElement('figcaption');
    legend.textContent = (post.media.length ? '비공개' : '사진 등록 전') + ' · 연결한 옷 ' + post.linked_items.length + '벌';
    tag.append(legend);el('posts').append(tag);
  }
  if (!el('posts').childElementCount && !page.next_cursor) el('posts').textContent='저장한 비공개 초안이 없습니다.';
  postCursor=page.next_cursor;el('morePosts').hidden=!postCursor;
}
async function makeCollage() {
  if (selected.size < 2 || !el('style').value) throw Error('옷을 두 벌 이상 고르고 스타일을 선택하세요.');
  const ids=[...selected.keys()], style=el('style').value;
  const canvas=document.createElement('canvas');
  canvas.width=800; canvas.height=ids.length>2?880:520;
  const ctx=canvas.getContext('2d');ctx.fillStyle='#f6f5f2';ctx.fillRect(0,0,canvas.width,canvas.height);
  for (const [i,id] of ids.entries()) {
    const item=await api('/garments/'+id);
    const imageUrl=item.image?.url;
    if (!imageUrl) throw Error('사진이 없는 옷을 제외하고 다시 선택하세요.');
    const resp=await fetch(storageUrl(imageUrl),{referrerPolicy:'no-referrer'});
    if (!resp.ok) throw Error('사진을 다시 불러와 주세요.');
    const bitmap=await createImageBitmap(await resp.blob());
    const h=ids.length>2?440:520, scale=Math.min(368/bitmap.width,(h-32)/bitmap.height);
    const w=bitmap.width*scale, bh=bitmap.height*scale;
    ctx.drawImage(bitmap,i%2*400+(400-w)/2,Math.floor(i/2)*h+(h-bh)/2,w,bh);bitmap.close();
  }
  if (JSON.stringify(ids)!==JSON.stringify([...selected.keys()]) || style!==el('style').value) throw Error('선택이 바뀌었습니다. 배치를 다시 확인하세요.');
  draft={owner,ids,style,png:canvas.toDataURL('image/png'),key:crypto.randomUUID()};
  remember();paintDraft();message('배치를 확인한 뒤 비공개로 저장하세요.');
}
async function saveDraft() {
  if (!draft || draft.owner!==owner) throw Error('현재 계정에서 배치를 다시 확인하세요.');
  draft.started=true;remember();paintDraft();
  const image=await (await fetch(draft.png)).blob();
  if (!draft.post) {
    const post=await api('/feed','POST',{caption:'',aesthetic_id:draft.style,garment_ids:draft.ids,visibility:'private'},draft.key+'-post');
    draft.post=post.id;remember();
  }
  const base='/feed/'+draft.post+'/media';
  if (!draft.uploaded) {
    const slot=await api(base,'POST',{content_type:'image/png',file_size:image.size},draft.key+'-media');
    if (draft.media && slot.media_id!==draft.media) throw Error('저장할 사진이 바뀌었습니다.');
    draft.media=slot.media_id;
    draft.uploaded=true;remember();
    const put=await fetch(storageUrl(slot.upload.url),{method:'PUT',headers:slot.upload.headers,body:image});
    if (!put.ok && ![400,409].includes(put.status)) throw Error('사진 업로드를 확인하지 못했습니다. 다시 시도하세요.');
  }
  try { await api(base+'/'+draft.media+'/complete-upload','POST',undefined,draft.key+'-complete'); }
  catch(error) {
    if (error.code==='UPLOAD_NOT_FOUND') {draft.uploaded=false;remember();}
    throw error;
  }
  sessionStorage.removeItem(draftKey());draft=null;selected.clear();
  garmentCursor=null;postCursor=null;paintDraft();
  message('비공개 초안을 저장했습니다.');await Promise.all([garments(),posts()]);
}
async function openAccount() {
  const profile=await api('/me');
  if (profile.id!==owner) throw Error('로그인 계정과 옷장 소유자가 다릅니다.');
  const {items}=await api('/aesthetics');
  for (const field of ['firstStyle','style']) el(field).replaceChildren(...items.map(item=>new Option(item.display_name,item.id)));
  if (!profile.onboarding_completed) {
    el('firstStyle').prepend(new Option('선택하세요','',true,true));
    const extras=el('extraStyles');
    extras.replaceChildren(...items.map(item=>{
      const label=document.createElement('label'),input=document.createElement('input');
      input.type='checkbox';input.value=item.id;label.append(input,item.display_name);return label;
    }));
    function updateStyles(){
      const main=el('firstStyle').value;
      const inputs=[...extras.querySelectorAll('input')];
      for(const input of inputs)if(input.value===main)input.checked=false;
      const full=inputs.filter(input=>input.checked).length>=2;
      for(const input of inputs){
        input.parentElement.hidden=input.value===main;
        input.disabled=input.value===main || (full && !input.checked);
      }
      el('finish').disabled=!main;
    }
    el('firstStyle').onchange=extras.onchange=updateStyles;updateStyles();
    el('setup').hidden=false;message('');return;
  }
  el('setup').hidden=true;el('library').hidden=false;el('owner').textContent=profile.display_name||'내 계정';
  openRegistration({owner,profile,api,action,photo,storageUrl,categories,refresh:async()=>{garmentCursor=null; await garments();}});
  const previous=JSON.parse(sessionStorage.getItem(draftKey())||'null');
  if (previous?.owner===owner) {draft=previous;el('style').value=draft.style;}
  message(sessionStorage.getItem('mafico-panel-login')?'로그인했습니다. 쇼핑몰의 마피코 패널에서 상품 사진을 고르세요.':'');
  await Promise.all([garments(),posts()]);
}
async function start() {
  const panelLogin=location.hash==='#from-closet-panel';
  if(panelLogin){sessionStorage.setItem('mafico-panel-login','1');history.replaceState(null,'',path);}
  const handoff = new URLSearchParams(location.hash.slice(1));
  const extension = handoff.get('extension');
  const nonce = handoff.get('transfer');
  if (/^[a-p]{32}$/.test(extension || '') && /^[a-f0-9-]{36}$/.test(nonce || '')) {
    sessionStorage.setItem('mafico-selected-photo',JSON.stringify({extension,nonce}));
    history.replaceState(null,'',path);
  }
  const resp=await fetch('/api/web-closet-config',{cache:'no-store'});
  if (!resp.ok) throw Error('계정 연결 설정을 읽지 못했습니다.');
  const config=await resp.json();storageOrigin=new URL(config.url).origin;
  const returned=new URL(location.href);
  auth=window.supabase.createClient(config.url,config.key,{auth:{flowType:'pkce',storage:localStorage,storageKey:'mafico-web-closet-auth'}}).auth;
  const {data,error}=await auth.getSession();
  const failed=error||returned.searchParams.has('error')||new URLSearchParams(returned.hash.slice(1)).has('error')||(!data.session && returned.searchParams.has('code'));
  history.replaceState(null,'',path);
  owner=data.session?.user.id;
  auth.onAuthStateChange((_event,session)=>{
    window.dispatchEvent(new Event('mafico-auth-change'));
    if ((session?.user.id||undefined)!==owner) {
      if (owner) sessionStorage.removeItem('mafico-selected-photo');
      location.replace(path);
    }
  });
  if (!owner) {
    el('login').hidden=false;message(failed?'로그인을 마치지 못했습니다. 다시 시도하세요.':'');
    if(panelLogin && !failed)el('kakao').click();
    return;
  }
  el('logout').hidden=false;await openAccount();
}
action('kakao',async()=>{
  // Supabase의 scopes는 기본 항목에 추가된다. 카카오에 보낼 scope를 명시한다.
  const {error}=await auth.signInWithOAuth({
    provider:'kakao',
    options:{redirectTo:location.origin+path,queryParams:{scope:'profile_nickname profile_image'}}
  });
  if (error) throw Error('카카오 로그인에 연결하지 못했습니다.');
});
action('logout',async()=>{
  sessionStorage.removeItem('mafico-selected-photo');
  const {error}=await auth.signOut({scope:'local'});
  if(error)throw Error('로그아웃을 완료하지 못했습니다. 다시 시도하세요.');
  sessionStorage.removeItem(draftKey());location.replace(path);
});
action('finish',async()=>{
  const id=el('firstStyle').value;
  if (!id) throw Error('대표 스타일을 선택하세요.');
  const extra=[...el('extraStyles').querySelectorAll('input:checked')].map(input=>({aesthetic_id:input.value,role:'sub'}));
  await api('/me/aesthetics','PUT',{preferences:[{aesthetic_id:id,role:'main'},...extra]});
  const saved=await api('/me/onboarding','PUT',{completed:true,tutorial_seen:false,knows_aesthetic:true});
  if (!saved.completed) throw Error('온보딩 저장을 확인하세요.');
  window.dispatchEvent(new Event('mafico-auth-change'));
  await openAccount();
});
el('style').onchange=discardPreview;
action('more',garments);action('morePosts',posts);action('preview',makeCollage);action('saveDraft',saveDraft);
el('retry').onclick=()=>location.reload();
const delay=location.hash==='#from-closet-panel' || location.search || matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1500;
Promise.all([new Promise(resolve=>setTimeout(resolve,delay)), start().catch(error=>{
  message(error.message||'계정 옷장을 열지 못했습니다.');el('retry').hidden=false;
})]).then(()=>{el('splash').hidden=true;});
