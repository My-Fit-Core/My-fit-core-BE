chrome.action.onClicked.addListener(tab => chrome.sidePanel.open({windowId:tab.windowId}));
importScripts('account-site.js','session.js');
const loginWindowKey='closet-login-window';
let openingLogin;
async function openLogin(hostId) {
  const previous=(await chrome.storage.session.get(loginWindowKey))[loginWindowKey];
  if (previous) {
    const tab=await chrome.tabs.get(previous.tabId).catch(()=>null);
    if (tab?.windowId===previous.windowId) {
      await chrome.windows.update(tab.windowId,{focused:true});
      return;
    }
  }
  const host=await chrome.windows.get(hostId);
  const width=Math.min(460,host.width),height=Math.min(740,host.height);
  const options={type:'popup',url:'about:blank',focused:true,width,height};
  let popup;
  try {
    popup=await chrome.windows.create({...options,left:host.left+host.width-width,top:host.top});
  } catch {
    popup=await chrome.windows.create(options);
  }
  const [tab]=await chrome.tabs.query({windowId:popup.id});
  try {
    await chrome.storage.session.set({[loginWindowKey]:{windowId:popup.id,tabId:tab.id,hostId}});
    await chrome.tabs.update(tab.id,{url:closetAccountPage+'#closet-popup'});
  } catch (error) {
    await chrome.windows.remove(popup.id).catch(()=>{});
    throw error;
  }
}
chrome.runtime.onMessage.addListener((message,sender,respond)=>{
  if (message.type!=='open-login-window' || sender.url!==chrome.runtime.getURL('panel.html')) return;
  openingLogin??=openLogin(message.hostId).finally(()=>{openingLogin=null;});
  openingLogin.then(()=>respond(true),()=>respond(false));
  return true;
});
chrome.tabs.onRemoved.addListener(async tabId=>{
  const popup=(await chrome.storage.session.get(loginWindowKey))[loginWindowKey];
  if (popup?.tabId===tabId) await chrome.storage.session.remove(loginWindowKey);
});
async function finishLogin(tab) {
  const popup=(await chrome.storage.session.get(loginWindowKey))[loginWindowKey];
  if (popup?.tabId!==tab.id || popup.windowId!==tab.windowId) return;
  const window=await chrome.windows.get(popup.windowId);
  await chrome.tabs.remove(tab.id);
  if (window.focused && popup.hostId!=null) await chrome.windows.update(popup.hostId,{focused:true}).catch(()=>{});
}
let sessionChange=0,lastToken;
let sessionQueue=Promise.resolve();
function enqueueSession(task) {
  const completion=sessionQueue.then(task);
  sessionQueue=completion.catch(()=>{});
  return completion;
}
chrome.runtime.onMessage.addListener((message,sender,respond)=>{
  if (message.type!=='account-session' || sender.frameId!==0 || !sender.tab) return;
  const page=new URL(sender.url);
  if (page.origin+page.pathname!==closetAccountPage) return;
  const {token,expiresAt}=message;
  if (token!==lastToken) {lastToken=token;++sessionChange;}
  const change=sessionChange;
  enqueueSession(async()=>{
    if (change!==sessionChange) return;
    if (typeof token!=='string' || !Number.isFinite(expiresAt) || expiresAt<=Date.now()/1000) {
      await chrome.storage.session.remove(closetSessionKey);return;
    }
    const current=await currentClosetAccount();
    if (change!==sessionChange) return;
    if (current?.owner && current.token===token) {
      await finishLogin(sender.tab);
      return;
    }
    if (current && current.token!==token) await chrome.storage.session.remove(closetSessionKey);
    let owner=null;
    try { owner=await checkClosetToken(token); }
    catch (error) { if (error.code!=='ONBOARDING_REQUIRED') throw error; }
    if (change!==sessionChange) return;
    await chrome.storage.session.set({[closetSessionKey]:{token,owner,expiresAt}});
    await finishLogin(sender.tab).catch(()=>{});
  }).then(()=>respond(true),async()=>{
    if (change===sessionChange) await chrome.storage.session.remove(closetSessionKey);
    respond(false);
  });
  return true;
});
chrome.runtime.onMessage.addListener((message,sender,respond)=>{
  if (message.type!=='verify-panel-onboarding' || sender.url!==chrome.runtime.getURL('panel.html')) return;
  const change=sessionChange;
  enqueueSession(async()=>{
    const account=await currentClosetAccount();
    if (!account || account.token!==message.token) return false;
    const owner=await checkClosetToken(account.token);
    if (change!==sessionChange) return false;
    await chrome.storage.session.set({[closetSessionKey]:{...account,owner}});
    return true;
  }).then(respond,()=>respond(false));
  return true;
});
async function visibleImage(tab, crop) {
  const active = async () => (await chrome.tabs.query({active:true,windowId:tab.windowId}))[0]?.id === tab.id;
  if (!await active()) throw Error('선택한 탭을 다시 여세요.');
  const shot = await chrome.tabs.captureVisibleTab(tab.windowId,{format:'png'});
  if (!await active()) throw Error('탭이 바뀌었습니다. 다시 선택하세요.');
  const bitmap = await createImageBitmap(await (await fetch(shot)).blob());
  try {
    const xScale=bitmap.width/crop.width,yScale=bitmap.height/crop.height;
    const w=(crop.right-crop.left)*xScale,h=(crop.bottom-crop.top)*yScale;
    if(w<2||h<2) throw Error('상품 사진을 화면에 표시한 뒤 선택하세요.');
    const scale=Math.min(1,900/Math.max(w,h));
    const canvas=new OffscreenCanvas(Math.max(1,Math.round(w*scale)),Math.max(1,Math.round(h*scale)));
    canvas.getContext('2d').drawImage(bitmap,crop.left*xScale,crop.top*yScale,w,h,0,0,canvas.width,canvas.height);
    const blob=await canvas.convertToBlob({type:'image/jpeg',quality:.88});
    const bytes=new Uint8Array(await blob.arrayBuffer());
    let binary='';
    for(let i=0;i<bytes.length;i+=8192) binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
    return 'data:image/jpeg;base64,'+btoa(binary);
  } finally {bitmap.close();}
}
async function collect(message,tab) {
  const session=await currentClosetSession();
  const keyForTab='picker-owner-'+tab.id;
  if (!session || (await chrome.storage.session.get(keyForTab))[keyForTab]!==session.owner ||
      await checkClosetToken(session.token)!==session.owner) throw Error('로그인한 뒤 상품 사진을 다시 고르세요.');
  const item=message.item;
  const fingerprint=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(session.owner+'\n'+item.url+'\n'+item.imageUrl));
  const id=Array.from(new Uint8Array(fingerprint),v=>v.toString(16).padStart(2,'0')).join('');
  const key='draft-'+id;
  if (!(await chrome.storage.local.get(key))[key]) {
    const captured=!/^data:image\/(?:jpeg|webp);base64,/.test(item.src);
    if(captured) item.src=await visibleImage(tab,message.crop);
    if(!/^https?:/.test(item.imageUrl)) delete item.imageUrl;
    await chrome.storage.local.set({[key]:{...item,id,owner:session.owner,captured,created:Date.now()}});
  }
  await chrome.storage.session.set({['selection-'+tab.id]:{id,owner:session.owner,at:Date.now()}});
}
chrome.runtime.onMessage.addListener((message,sender,respond)=>{
  if(message.type!=='selection'||!sender.tab)return;
  collect(message,sender.tab).then(()=>respond(true),async error=>{
    await chrome.storage.session.set({['selection-'+sender.tab.id]:{error:error.message,at:Date.now()}});
    respond(false);
  });
  return true;
});
chrome.tabs.onRemoved.addListener(id=>chrome.storage.session.remove(['selection-'+id,'picker-owner-'+id]));
chrome.runtime.onMessageExternal.addListener((request,sender,respond)=>{
  if (request?.type!=='read-selected-photo' || !Number.isInteger(sender.tab?.id) || sender.frameId!==0) return;
  const key='account-import-'+sender.tab.id;
  (async()=>{
    const pending=(await chrome.storage.session.get(key))[key];
    if (!pending || pending.expires<Date.now() || pending.nonce!==request.nonce) return {};
    const session=await currentClosetSession();
    if (!session || pending.owner!==session.owner) return {};
    const page=new URL(sender.url);
    if (page.origin+page.pathname!==pending.url) return {};
    const item=(await chrome.storage.local.get(pending.item))[pending.item];
    if (item?.owner && item.owner!==session.owner) return {};
    if (!/^data:image\/(png|webp|jpeg);base64,/i.test(item?.src)) return {};
    return {image:item.src};
  })().then(respond,()=>respond({}));
  return true;
});
chrome.tabs.onRemoved.addListener(id=>chrome.storage.session.remove('account-import-'+id));
