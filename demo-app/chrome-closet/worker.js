chrome.action.onClicked.addListener(tab => chrome.sidePanel.open({windowId:tab.windowId}));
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
  const item=message.item;
  const fingerprint=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(item.url+'\n'+item.imageUrl));
  const id=Array.from(new Uint8Array(fingerprint),v=>v.toString(16).padStart(2,'0')).join('');
  const key='draft-'+id;
  if (!(await chrome.storage.local.get(key))[key]) {
    const captured=!/^data:image\/(?:jpeg|webp);base64,/.test(item.src);
    if(captured) item.src=await visibleImage(tab,message.crop);
    if(!/^https?:/.test(item.imageUrl)) delete item.imageUrl;
    await chrome.storage.local.set({[key]:{...item,id,captured,created:Date.now()}});
  }
  await chrome.storage.session.set({['selection-'+tab.id]:{id,at:Date.now()}});
}
chrome.runtime.onMessage.addListener((message,sender,respond)=>{
  if(message.type!=='selection'||!sender.tab)return;
  collect(message,sender.tab).then(()=>respond(true),async error=>{
    await chrome.storage.session.set({['selection-'+sender.tab.id]:{error:error.message,at:Date.now()}});
    respond(false);
  });
  return true;
});
chrome.tabs.onRemoved.addListener(id=>chrome.storage.session.remove('selection-'+id));
chrome.runtime.onMessageExternal.addListener((request,sender,respond)=>{
  if (request?.type!=='read-selected-photo' || !Number.isInteger(sender.tab?.id) || sender.frameId!==0) return;
  const key='account-import-'+sender.tab.id;
  (async()=>{
    const pending=(await chrome.storage.session.get(key))[key];
    if (!pending || pending.expires<Date.now() || pending.nonce!==request.nonce) return {};
    const page=new URL(sender.url);
    if (page.origin+page.pathname!==pending.url) return {};
    const item=(await chrome.storage.local.get(pending.item))[pending.item];
    if (!/^data:image\/(png|webp|jpeg);base64,/i.test(item?.src)) return {};
    return {image:item.src};
  })().then(respond,()=>respond({}));
  return true;
});
chrome.tabs.onRemoved.addListener(id=>chrome.storage.session.remove('account-import-'+id));
