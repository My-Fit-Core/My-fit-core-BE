const el=id=>document.getElementById(id);
const labels={owned:'내 옷장',wish:'위시리스트',feed:'SNS 피드'};
const status=text=>{el('status').textContent=text;};
let view='pick',preview=null,tabId,revision=0,job=null,choices=[];
const draftKey=id=>'draft-'+id;
let cancelExtraction, remoteRequest, generatedPhoto;
let signedInOwner, expiryTimer, authRevision=0;
const entryReady=new Promise(resolve=>setTimeout(resolve,matchMedia('(prefers-reduced-motion: reduce)').matches?0:1500));
el('signIn').onclick=async()=>{
  const button=el('signIn');
  button.disabled=true;
  try {
    const host=await chrome.windows.getCurrent();
    const opened=await chrome.runtime.sendMessage({type:'open-login-window',hostId:host.id});
    if (!opened) throw Error();
  } catch {
    el('loginStatus').textContent='인증 창을 열지 못했습니다. 다시 눌러 주세요.';
  } finally { button.disabled=false; }
};
function loginNotice(open) {
  el('loginStatus').textContent=open?'카카오 인증 창에서 계속하세요. 로그인을 마치면 이 패널로 돌아옵니다.':'';
}
chrome.storage.session.get('closet-login-window').then(data=>loginNotice(data['closet-login-window']));
el('accountLink').hidden=true;
el('feedLink').hidden=false;
el('feedLink').onclick=()=>navigate('feed');
function belongsHere(item){return !!signedInOwner && item?.owner===signedInOwner;}
async function syncPanel(){
  const revisionNumber=++authRevision;
  const session=await currentClosetAccount();
  await entryReady;
  if(revisionNumber!==authRevision)return;
  clearTimeout(expiryTimer);
  if(session)expiryTimer=setTimeout(syncPanel,Math.max(0,session.expiresAt*1000-Date.now()));
  const owner=session?.owner;
  const main=document.querySelector('main.closet');
  el('authGate').hidden=!!owner;
  el('authNote').textContent=session && !owner
    ? '모바일에서 가입과 추구미 설정을 마친 뒤 다시 로그인하세요.'
    : '모바일에서 가입한 마피코 계정으로 로그인하세요.';
  main.hidden=main.inert=!owner;
  el('splash').hidden=true;
  if(signedInOwner===owner)return;
  signedInOwner=owner; ++revision;
  cancelExtraction?.();show(null);el('items').replaceChildren();
  await navigate('pick');
  if(owner)await refresh();
}
async function sessionForAction(verify=false){
  const session=await currentClosetSession();
  if(!signedInOwner || !session || session.owner!==signedInOwner){await syncPanel();throw Error('먼저 로그인하세요.');}
  if(verify){
    try {
      if(await checkClosetToken(session.token)!==session.owner)throw Error('계정을 다시 확인하세요.');
    } catch(error){
      if([401,403].includes(error.status) && (await currentClosetSession())?.token===session.token)await chrome.storage.session.remove(closetSessionKey);
      throw error;
    }
  }
  if(signedInOwner!==session.owner)throw Error('계정이 바뀌었습니다.');
  return session;
}
function selectedPhoto(){
  return choices[Number(el('pieces').value)]?.src || preview?.cutout || preview?.applied || (preview?.transparent && preview.src);
}
function targetLabel(){
  return choices[Number(el('pieces').value)]?.label || preview?.cutoutLabel || (preview?.transparent ? '투명 배경 원본' : '');
}
function detailsForTarget(clearSuggestions = preview.analysisLabel !== targetLabel()){
  const attributes={...preview.attributes}, attributeSources={...preview.attributeSources};
  if(clearSuggestions){
    for(const key of Object.keys(attributeSources)){
      if(attributeSources[key]==='gemini'){delete attributes[key];delete attributeSources[key];}
    }
  }
  return {attributes,attributeSources,analysisLabel:targetLabel()};
}
function resetRemote(){
  remoteRequest?.abort();
  remoteRequest=null;
  generatedPhoto=null;
  el('aiConsent').checked=false;
  el('outlineConsent').checked=false;
  el('generated').hidden=true;
  el('aiAfter').removeAttribute('src');
  el('portraitOriginal').open=false;
  el('portraitOriginal').hidden=true;
  el('portraitSource').removeAttribute('src');
  remoteControls();
}
function remoteControls(){
  el('outlineTools').hidden=!preview?.point || Boolean(preview?.applied);
  el('teamTools').hidden=el('outlineTools').hidden;
  el('teamExtract').disabled=Boolean(remoteRequest || job);
  el('findOutline').disabled=!el('outlineConsent').checked || Boolean(remoteRequest) || Boolean(job);
  el('aiStudio').hidden=!selectedPhoto();
  for(const id of ['analyze','portrait']) el(id).disabled=!el('aiConsent').checked || Boolean(remoteRequest);
}
function editFields(){
  renderGarmentEditor(el('garmentDetails'),preview,(patch,key)=>{
    if(key==='colorName' && garmentPalette[patch.attributes.colorName]){
      patch.color=garmentPalette[patch.attributes.colorName];patch.colorEdited=true;el('color').value=patch.color;
    }
    updateDraft(patch).catch(()=>status('상세 정보를 보관하지 못했습니다. 저장 공간을 확인하세요.'));
  });
}
function clearResults(){
  choices=[];el('review').hidden=true;el('result').removeAttribute('src');
}
function show(item){
  preview=item;
  clearResults();
  resetRemote();
  el('preview').hidden=!item;
  el('emptyHint').hidden=Boolean(item);
  if(!item)return;
  editFields();
  el('photo').src=item.applied||item.src;
  el('compareOriginal').src=item.src;
  el('name').value=item.name;
  el('category').value=item.category||'';
  el('color').value=item.color||'#808080';
  el('destination').value=item.group||'owned';
  el('revert').hidden=!item.applied;
  el('extract').disabled=Boolean(job);
  el('sourceNote').textContent=item.applied?'적용한 대표 사진입니다.':'원하는 옷을 사진에서 누르면 그 위치에서 다시 추출합니다.';
  if(item.transparent && !item.applied) el('sourceNote').textContent='투명 배경 원본입니다. 그대로 저장하거나 사진 속 옷을 눌러 추출하세요.';
}
async function refresh(id=preview?.id, autoExtract=false, destination){
  const token=++revision;
  const all=await chrome.storage.local.get(null);
  if(token!==revision)return;
  const names=[...new Set(Object.values(all).filter(belongsHere).map(item=>item?.attributes?.closetName).filter(Boolean))];
  el('closetNames').replaceChildren(...names.map(value=>new Option(value,value)));
  const drafts=Object.entries(all).filter(([key,item])=>key.startsWith('draft-') && belongsHere(item)).map(([,v])=>v).sort((a,b)=>b.created-a.created);
  el('drafts').replaceChildren(...drafts.map(v=>new Option(v.name,v.id)));
  el('queue').hidden=drafts.length < 2;
  const item=drafts.find(v=>v.id===id)||drafts[0];
  if(item && item.id===id && destination && !item.group){
    item.group=destination;
    await chrome.storage.local.set({[draftKey(id)]:item});
    if(token!==revision)return;
  }
  if(item)el('drafts').value=item.id;
  show(item);
  if(autoExtract && item && !item.applied && !item.transparent) el('extract').click();
}
async function updateDraft(patch){
  if(!preview)return;
  const item={...preview,...patch};
  const previous=preview;
  preview=item;
  try {await chrome.storage.local.set({[draftKey(item.id)]:item});}
  catch(error){if(preview===item)show(previous);throw error;}
}
async function registerPhoto(item) {
  const session=await sessionForAction(true);
  if (session.owner!==item.owner) throw Error('계정을 다시 확인하세요.');
  const nonce=crypto.randomUUID();
  const target=new URL(closetAccountPage);
  const tab=await chrome.tabs.create({url:'about:blank'});
  await chrome.storage.session.set({['account-import-'+tab.id]:{
    nonce,owner:session.owner,item:item.storageKey,url:target.href,expires:Date.now()+20*60*1000
  }});
  target.hash=new URLSearchParams({extension:chrome.runtime.id,transfer:nonce}).toString();
  await chrome.tabs.update(tab.id,{url:target.href});
}
async function renderCollection() {
  const section=view,owner=signedInOwner;
  const items = Object.entries(await chrome.storage.local.get(null))
    .filter(([key,item]) => key.startsWith('item-') && belongsHere(item) && item.group === view)
    .map(([,item]) => item).sort((a,b) => b.created-a.created);
  if(section!==view || owner!==signedInOwner)return;
  const list = el('items');
  list.replaceChildren();
  el('heading').textContent = view==='wish' ? labels.wish+' · '+items.length : labels[view];
  el('localHeading').hidden=view!=='owned' || !items.length;
  if (!items.length && view==='wish') {
    const empty = document.createElement('p');
    empty.className = 'empty-list';
    empty.textContent = '아직 담은 옷이 없어요.';
    const destination=view;
    const choose=document.createElement('button');
    choose.className='primary';
    choose.textContent='상품 사진 고르기';
    choose.onclick=()=>startPicker(destination);
    list.append(empty,choose);
  }
  for (const item of items) {
    const card = document.createElement('article');
    const img = new Image();
    img.alt = item.name;
    img.referrerPolicy = 'no-referrer';
    img.onerror = () => {img.alt = '사진을 불러올 수 없어요. 원본 페이지를 열어 보세요.';};
    img.src = item.src;
    const link = document.createElement('a');
    link.href = item.url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = item.name;
    const site = document.createElement('small');
    site.textContent = new URL(item.url).hostname || '로컬 시연 페이지';
    card.append(img,link,site);
    const format = /^data:image\/(png|webp|jpeg);base64,/i.exec(item.src);
    if (format) {
      const register=document.createElement('button');
      register.textContent='계정 옷장에 등록';
      register.onclick=async()=>{
        register.disabled=true;
        try {
          await registerPhoto(item);
        } catch {status('계정 옷장을 열지 못했습니다. 대표 사진을 내려받아 등록하세요.');}
        finally {register.disabled=false;}
      };
      card.append(register);
      const savePhoto=document.createElement('a');
      savePhoto.href=item.src;
      savePhoto.download='mafico-'+item.id+'.'+format[1];
      savePhoto.textContent='대표 사진 내려받기';
      card.append(savePhoto);
    }
    const details=document.createElement('details'), summary=document.createElement('summary'), editor=document.createElement('div');
    details.className='saved-details';summary.textContent='상세 정보';editor.className='garment-details';
    details.append(summary,editor);card.append(details);
    details.ontoggle=()=>{
      if(!details.open || editor.childElementCount)return;
      renderGarmentEditor(editor,item,async(patch,key)=>{
        if(key==='colorName' && garmentPalette[patch.attributes.colorName]) patch.color=garmentPalette[patch.attributes.colorName];
        Object.assign(item,patch);
        try {await chrome.storage.local.set({[item.storageKey]:item});status('상세 정보를 저장했습니다.');}
        catch {status('저장 공간을 확인하세요.');await renderCollection();}
      });
    };
    if (item.category) {
      const meta=document.createElement('small');
      meta.textContent=item.category+(item.color?' · '+item.color:'');
      card.append(meta);
    }
    if(item.original && item.src!==item.original){
      const revert=document.createElement('button');
      revert.textContent='원본으로 복원';
      revert.onclick=async()=>{
        await chrome.storage.local.set({[item.storageKey]:{...item,src:item.original}});
        await renderCollection();
      };
      card.append(revert);
    }
    list.append(card);
  }
}
async function navigate(next){
  if(next!==view){cancelExtraction?.();resetRemote();}
  view=next;
  for(const b of document.querySelectorAll('[data-view]')) b.setAttribute('aria-pressed',String(b.dataset.view===view));
  el('pick').hidden=view!=='pick';el('collection').hidden=view==='pick';status('');
  el('feedLink').setAttribute('aria-pressed',String(view==='feed'));
  el('localHeading').hidden=true;
  el('items').replaceChildren();
  resetAccountList();
  if(view==='owned' || view==='feed') loadAccountList();
  if(view!=='pick')await renderCollection();
}
for(const b of document.querySelectorAll('[data-view]'))b.onclick=()=>navigate(b.dataset.view);
el('drafts').onchange=()=>{cancelExtraction?.();refresh(el('drafts').value);};
for(const [field,key] of [['name','name'],['destination','group'],['category','category'],['color','color']]){
  el(field).onchange=async()=>{
    const patch={[key]:el(field).value};
    if(key==='name')resetRemote();
    if(key==='color'||key==='category')patch[key+'Edited']=true;
    await updateDraft(patch);
    if(field==='name'&&el('drafts').selectedOptions.length)el('drafts').selectedOptions[0].text=el('name').value;
  };
}
async function activeTab(){
  const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
  tabId=tab?.id;
}
let pickerDestination;
async function startPicker(destination){
  pickerDestination=null;
  await navigate('pick');
  let session;
  try {session=await sessionForAction(true);} catch(error){status(error.message);return;}
  try{
    await activeTab();
    pickerDestination={tabId,destination};
    await chrome.storage.session.set({['picker-owner-'+tabId]:session.owner});
    await chrome.scripting.executeScript({target:{tabId},files:['image-point.js','pick.js']});
    status('쇼핑몰 페이지에서 옷 사진을 누르세요. 선택한 사진은 등록 후보에 표시됩니다.');
  }catch{
    pickerDestination=null;
    status('이 탭에서 사진 선택을 시작하지 못했습니다. 쇼핑몰 탭에서 Chrome 툴바의 마피코 확장을 열고 다시 시도하세요.');
  }
}
el('start').onclick=()=>startPicker();
let processor;
function finish(){
  job=null;cancelExtraction=null;el('extract').disabled=false;remoteControls();
}
el('extract').onclick=async()=>{
  try {await sessionForAction(true);} catch(error){status(error.message);return;}
  if(!preview||job)return;
  clearResults();resetRemote();job=crypto.randomUUID();
  remoteControls();
  const candidateId=preview.id,request=job;
  el('extract').disabled=true;status('이 브라우저에서 의류를 찾습니다. 첫 실행 때 모델 29MB를 받습니다.');
  if(!processor)processor=new Worker('segment.mjs',{type:'module'});
  const timeout=setTimeout(()=>fail('처리 시간이 초과됐습니다.'),180000);
  cancelExtraction=()=>{clearTimeout(timeout);processor?.terminate();processor=null;finish();};
  function fail(message){
    clearTimeout(timeout);processor?.terminate();processor=null;finish();status(message+' 원본을 저장하거나 다시 시도하세요.');
  }
  processor.onerror=()=>fail('처리기를 실행하지 못했습니다.');
  processor.onmessage=({data})=>{
    if(data.id!==request)return;
    clearTimeout(timeout);finish();
    if(preview?.id!==candidateId)return;
    if(data.error){status('의상 추출 실패 · '+data.error);return;}
    choices=data.choices;
    if(!choices.length){status('의류를 찾지 못했습니다. 다른 사진을 고르거나 원본을 저장하세요.');return;}
    el('pieces').replaceChildren(...choices.map((v,i)=>new Option(v.label,String(i))));
    el('result').src=choices[0].src;el('review').hidden=false;
    el('localFinding').textContent=choices[0].label+' · 대표 색 '+choices[0].color;
    resetRemote();el('pieces').focus();
    status(data.pointMatched===false
      ? '누른 위치에서 의류를 찾지 못했습니다. 원본에서 옷을 다시 누르거나 목록에서 대상을 고르세요.'
      : '대상을 고른 뒤 적용하거나 AI 속성 제안을 확인하세요.');
  };
  processor.postMessage({id:request,src:preview.src,point:preview.point});
};
el('photo').onclick=el('compareOriginal').onclick=async e=>{
  if(!preview || preview.applied || job)return;
  const id=preview.id,point=globalThis.closetImagePoint(e.currentTarget,e);
  if(!point)return;
  resetRemote();
  const {attributes,attributeSources}=detailsForTarget(true);
  try {
    await updateDraft({point,cutout:null,cutoutLabel:'',analysisLabel:'',attributes,attributeSources});
    if(preview?.id===id){editFields();el('extract').click();}
  }
  catch {status('선택 위치를 저장하지 못했습니다.');}
};
el('pieces').onchange=()=>{
  const piece=choices[el('pieces').value];
  el('result').src=piece.src;el('localFinding').textContent=piece.color ? piece.label+' · 대표 색 '+piece.color : piece.label;resetRemote();
};
el('dismiss').onclick=()=>{clearResults();resetRemote();status('기존 대표 사진을 유지합니다.');};
el('use').onclick=async()=>{
  const piece=choices[el('pieces').value];if(!preview||!piece)return;
  const category=preview.categoryEdited || (preview.analysisLabel===piece.label && preview.category) ? preview.category : piece.category;
  const color=preview.colorEdited || (preview.analysisLabel===piece.label && preview.color) ? preview.color : piece.color;
  await updateDraft({...detailsForTarget(),applied:piece.src,cutout:piece.src,cutoutLabel:piece.label,category,color});
  show(preview);status('등록 후보에 적용했습니다.');
};
el('revert').onclick=async()=>{await updateDraft({applied:null});show(preview);};
el('aiConsent').onchange=()=>{if(!el('aiConsent').checked)resetRemote();else remoteControls();};
el('outlineConsent').onchange=()=>{if(!el('outlineConsent').checked)resetRemote();else remoteControls();};
async function renderOutline(source,{outer,holes}){
  const image=new Image();image.src=source;await image.decode();
  const canvas=document.createElement('canvas');
  canvas.width=image.naturalWidth;canvas.height=image.naturalHeight;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  const sx=(canvas.width-1)/1000,sy=(canvas.height-1)/1000;
  function fillPolygons(polygons){
    for(const poly of polygons){
      ctx.beginPath();ctx.moveTo(poly[0][0]*sx,poly[0][1]*sy);
      for(const [x,y] of poly.slice(1))ctx.lineTo(x*sx,y*sy);
      ctx.closePath();ctx.fill();
    }
  }
  fillPolygons(outer);ctx.globalCompositeOperation='destination-out';fillPolygons(holes);
  ctx.globalCompositeOperation='source-in';ctx.drawImage(image,0,0);
  const rgba=ctx.getImageData(0,0,canvas.width,canvas.height).data;
  if(!rgba.some((value,index)=>index%4===3 && value>=128))throw Error('보이는 의류 영역이 없습니다. 원본에서 옷을 다시 고르세요.');
  return canvas.toDataURL('image/webp',.9);
}
async function requestGemini(task){
  const isOutline=task==='outline';
  const target=isOutline ? preview?.src : selectedPhoto(), id=preview?.id;
  const consent=el(isOutline?'outlineConsent':'aiConsent');
  if(!target || !consent.checked || remoteRequest || (isOutline && (!preview?.point || preview.applied || job)))return;
  const controller=new AbortController();
  remoteRequest=controller;remoteControls();el('generated').hidden=true;generatedPhoto=null;
  const current=()=>!controller.signal.aborted && preview?.id===id && (isOutline ? preview.src : selectedPhoto())===target && view==='pick';
  const notices={outline:'원본에서 누른 옷의 윤곽을 찾습니다.',attributes:'선택한 옷의 속성을 분석합니다.',portrait:'선택한 한 벌의 단독컷을 만듭니다.'};
  status(notices[task]);
  try{
    const session=await sessionForAction();
    const response=await fetch('http://127.0.0.1:4179/'+task,{
      method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+session.token},body:JSON.stringify({image:target,productName:preview.name,...(isOutline ? {point:preview.point} : {})}),
      signal:controller.signal
    });
    const result=await response.json();
    if(!current())return;
    if(!response.ok)throw Error(result.error || 'AI 요청을 완료하지 못했습니다.');
    if(isOutline){
      const src=await renderOutline(target,result);
      if(!current())return;
      const label='Gemini · 누른 옷의 윤곽';
      addMaskCandidate(label,src);
      el('aiConsent').checked=false;el('outlineConsent').checked=false;
      status('원본과 윤곽을 비교하고 맞으면 이 의류 적용을 누르세요.');
    }else if(task==='attributes'){
      const {attributes,attributeSources}=detailsForTarget();
      for(const key of Object.keys(attributeSources)){
        if(attributeSources[key]==='gemini'){delete attributes[key];delete attributeSources[key];}
      }
      for(const [key,value] of Object.entries(result.attributes)){
        if(Object.hasOwn(garmentFields,key) && !garmentFields[key].sellerField && attributeSources[key]!=='user'){
          attributes[key]=value;attributeSources[key]='gemini';
        }
      }
      const patch={attributes,attributeSources,analysisLabel:targetLabel()};
      if(result.attributes.category && !preview.categoryEdited)patch.category=result.attributes.category;
      if(garmentPalette[attributes.colorName] && !preview.colorEdited)patch.color=garmentPalette[attributes.colorName];
      await updateDraft(patch);
      if(!current())return;
      el('category').value=preview.category||'';el('color').value=preview.color||'#808080';editFields();
      status(Object.keys(result.attributes).length
        ? 'AI 제안을 확인하세요. 소재는 사진을 바탕으로 한 추정입니다.'
        : '이 사진에서 속성을 확인하지 못했습니다. 옷 이름과 선택 영역을 확인하세요.');
    }else{
      const image=new Image();image.src=result.image;await image.decode();
      if(!current())return;
      const scale=Math.min(1,850/Math.max(image.width,image.height)), canvas=document.createElement('canvas');
      canvas.width=Math.max(1,Math.round(image.width*scale));canvas.height=Math.max(1,Math.round(image.height*scale));
      canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);
      generatedPhoto=canvas.toDataURL('image/webp',.9);el('aiAfter').src=generatedPhoto;el('aiBefore').src=target;
      el('portraitOriginal').open=false;
      el('portraitOriginal').hidden=target===preview.src;
      if(target!==preview.src)el('portraitSource').src=preview.src;
      el('generated').hidden=false;status('단독컷을 비교한 뒤 적용하세요.');
    }
  }catch(error){
    if(current())status(error instanceof TypeError?'Gemini 시험 서버에 연결하지 못했습니다. 원본은 저장할 수 있습니다.':error.message);
  }finally{if(remoteRequest===controller){remoteRequest=null;remoteControls();}}
}
el('analyze').onclick=()=>requestGemini('attributes');
function addMaskCandidate(label,src){
  choices=choices.filter(v=>v.label!==label);
  choices.push({label,src,category:'',color:null});
  el('pieces').replaceChildren(...choices.map((v,i)=>new Option(v.label,String(i))));
  el('pieces').value=String(choices.length-1);
  el('result').src=src;el('review').hidden=false;el('localFinding').textContent=label;
}
el('teamExtract').onclick=async()=>{
  if(!preview?.point || preview.applied || remoteRequest || job)return;
  resetRemote();
  const controller=new AbortController(), item=preview;
  remoteRequest=controller;remoteControls();status('팀 모델이 누른 위치의 옷을 찾습니다.');
  try{
    const session=await sessionForAction();
    const response=await fetch('http://127.0.0.1:4180/cutout',{
      method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+session.token},signal:controller.signal,
      body:JSON.stringify({image:item.src,point:item.point})
    });
    const result=await response.json();
    if(controller.signal.aborted || preview?.id!==item.id)return;
    if(!response.ok)throw Error(result.error || '팀 모델이 옷을 찾지 못했습니다.');
    if(typeof result.image!=='string' || !result.image.startsWith('data:image/webp;base64,'))throw Error('팀 모델의 사진을 읽을 수 없습니다.');
    addMaskCandidate('팀 모델 · '+(result.label || result.category),result.image);
    status('원본과 팀 모델의 누끼를 확인하세요. 선택한 누끼로 속성을 분석할 수 있습니다.');
  }catch(error){
    if(!controller.signal.aborted)status(error instanceof TypeError?'이 PC의 팀 모델 시험 서버 연결을 확인하세요.':error.message);
  }finally{
    if(remoteRequest===controller){remoteRequest=null;remoteControls();}
  }
};
el('findOutline').onclick=()=>requestGemini('outline');
el('portrait').onclick=()=>requestGemini('portrait');
el('cancelPortrait').onclick=()=>{resetRemote();status('현재 대표 사진을 유지합니다.');};
el('applyPortrait').onclick=async()=>{
  if(!preview||!generatedPhoto)return;
  try{await updateDraft({...detailsForTarget(),cutout:selectedPhoto(),cutoutLabel:targetLabel(),applied:generatedPhoto});show(preview);status('단독컷을 적용했습니다. 저장 위치를 확인하세요.');}
  catch{status('단독컷을 보관하지 못했습니다. 저장 공간을 확인하세요.');}
};
el('discard').onclick=async()=>{if(preview){await chrome.storage.local.remove(draftKey(preview.id));await refresh();status('후보를 삭제했습니다.');}};
el('save').onclick=async()=>{
  if(!preview)return;
  const candidate=preview,group=el('destination').value;
  if(!belongsHere(candidate))return;
  const storageKey='item-'+group+'-'+candidate.id;
  const item={id:candidate.id,owner:candidate.owner,storageKey,group,original:candidate.src,src:candidate.applied||candidate.src,url:candidate.url,imageUrl:candidate.imageUrl,name:el('name').value.trim()||'선택한 옷',category:el('category').value,color:candidate.color||null,attributes:candidate.attributes||{},attributeSources:candidate.attributeSources||{},created:Date.now()};
  el('save').disabled=true;
  try{
    await chrome.storage.local.set({[storageKey]:item});
    await chrome.storage.local.remove(draftKey(candidate.id));await refresh();await navigate(group);
    if(group==='owned') {
      try { await registerPhoto(item);status('등록 화면에서 옷을 확인하세요.'); }
      catch {status('사진은 이 기기에 보관했습니다. 내 옷장에서 계정 등록을 다시 시도하세요.');}
    } else status('이 기기의 위시리스트에 저장했습니다.');
  }catch{status('저장하지 못했습니다. 저장 공간을 확인하세요.');}
  finally{el('save').disabled=false;}
};
chrome.storage.onChanged.addListener((changes,area)=>{
  if(area==='session' && changes['closet-login-window']) loginNotice(changes['closet-login-window'].newValue);
  if(area==='session' && changes[closetSessionKey]){syncPanel();return;}
  if(!signedInOwner)return;
  const event=changes['selection-'+tabId]?.newValue;
  if(area==='session'&&event){
    const destination=pickerDestination?.tabId===tabId ? pickerDestination.destination : undefined;
    pickerDestination=null;
    if(event.error){status(event.error);return;}
    if(event.owner!==signedInOwner)return;
    cancelExtraction?.();navigate('pick');refresh(event.id,true,destination);
  }
  if(area==='local'&&(view==='owned'||view==='wish')&&!document.querySelector('.saved-details[open]'))renderCollection();
});
chrome.tabs.onActivated.addListener(activeTab);
activeTab();syncPanel();

window.addEventListener('focus',()=>{
  if (signedInOwner && view==='owned') {resetAccountList();loadAccountList();}
});
