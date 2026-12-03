const el=id=>document.getElementById(id);
const labels={owned:'옷장',wish:'위시리스트'};
const status=text=>{el('status').textContent=text;};
let view='pick',preview=null,tabId,revision=0,job=null,choices=[];
const draftKey=id=>'draft-'+id;
function clearResults(){
  choices=[];el('review').hidden=true;el('result').removeAttribute('src');
}
function show(item){
  preview=item;
  clearResults();
  el('preview').hidden=!item;
  el('emptyHint').hidden=Boolean(item);
  if(!item)return;
  el('photo').src=item.applied||item.src;
  el('compareOriginal').src=item.src;
  el('name').value=item.name;
  el('category').value=item.category||'';
  el('color').value=item.color||'#808080';
  el('destination').value=item.group||'wish';
  el('revert').hidden=!item.applied;
  el('extract').disabled=Boolean(job);
  el('sourceNote').textContent=item.captured?'화면에 보인 상품 영역을 가져왔습니다.':'선택한 상품 사진을 가져왔습니다.';
}
async function refresh(id=preview?.id){
  const token=++revision;
  const all=await chrome.storage.local.get(null);
  if(token!==revision)return;
  const drafts=Object.entries(all).filter(([key])=>key.startsWith('draft-')).map(([,v])=>v).sort((a,b)=>b.created-a.created);
  el('drafts').replaceChildren(...drafts.map(v=>new Option(v.name,v.id)));
  el('queue').hidden=drafts.length < 2;
  const item=drafts.find(v=>v.id===id)||drafts[0];
  if(item)el('drafts').value=item.id;
  show(item);
}
async function updateDraft(patch){
  if(!preview)return;
  const item={...preview,...patch};
  preview=item;
  await chrome.storage.local.set({[draftKey(item.id)]:item});
}
async function renderCollection() {
  const items = Object.entries(await chrome.storage.local.get(null))
    .filter(([key,item]) => key.startsWith('item-') && item.group === view)
    .map(([,item]) => item).sort((a,b) => b.created-a.created);
  const list = el('items');
  list.replaceChildren();
  el('heading').textContent = labels[view] + ' · ' + items.length;
  if (!items.length) {
    const empty = document.createElement('p');
    empty.className = 'empty-list';
    empty.textContent = '아직 담은 옷이 없어요.';
    list.append(empty);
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
    if (item.category) {
      const meta=document.createElement('small');
      meta.textContent=item.category+(item.color?' · '+item.color:'');
      card.append(meta);
    }
    if(item.original && item.src!==item.original){
      const revert=document.createElement('button');
      revert.textContent='원본으로 복원';
      revert.onclick=async()=>{await chrome.storage.local.set({[item.storageKey]:{...item,src:item.original}});};
      card.append(revert);
    }
    list.append(card);
  }
}
async function navigate(next){
  view=next;
  for(const b of document.querySelectorAll('[data-view]')) b.setAttribute('aria-pressed',String(b.dataset.view===view));
  el('pick').hidden=view!=='pick';el('collection').hidden=view==='pick';status('');
  if(view!=='pick')await renderCollection();
}
for(const b of document.querySelectorAll('[data-view]'))b.onclick=()=>navigate(b.dataset.view);
el('drafts').onchange=()=>refresh(el('drafts').value);
for(const [field,key] of [['name','name'],['destination','group'],['category','category'],['color','color']]){
  el(field).onchange=async()=>{
    const patch={[key]:el(field).value};
    if(key==='color'||key==='category')patch[key+'Edited']=true;
    await updateDraft(patch);
    if(field==='name'&&el('drafts').selectedOptions.length)el('drafts').selectedOptions[0].text=el('name').value;
  };
}
async function activeTab(){
  const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
  tabId=tab?.id;
}
el('start').onclick=async()=>{
  try{
    await activeTab();await chrome.scripting.executeScript({target:{tabId},files:['pick.js']});
    status('쇼핑 페이지에서 상품 사진을 클릭하세요. Esc로 취소합니다.');
  }catch{status('쇼핑 페이지의 툴바에서 확장 아이콘을 다시 누르세요.');}
};
let processor;
function finish(){
  job=null;el('extract').disabled=false;
}
el('extract').onclick=()=>{
  if(!preview||job)return;
  clearResults();job=crypto.randomUUID();
  const candidateId=preview.id,request=job;
  el('extract').disabled=true;status('이 브라우저에서 의류를 찾습니다. 첫 실행 때 모델 29MB를 받습니다.');
  if(!processor)processor=new Worker('segment.mjs',{type:'module'});
  const timeout=setTimeout(()=>fail('처리 시간이 초과됐습니다.'),180000);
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
    el('pieces').focus();status('대상을 고른 뒤 적용하세요.');
  };
  processor.postMessage({id:request,src:preview.src});
};
el('pieces').onchange=()=>{el('result').src=choices[el('pieces').value].src;};
el('dismiss').onclick=()=>{clearResults();status('기존 대표 사진을 유지합니다.');};
el('use').onclick=async()=>{
  const piece=choices[el('pieces').value];if(!preview||!piece)return;
  await updateDraft({applied:piece.src,category:preview.categoryEdited?preview.category:piece.category,color:preview.colorEdited?preview.color:piece.color});
  show(preview);status('등록 후보에 적용했습니다.');
};
el('revert').onclick=async()=>{await updateDraft({applied:null});show(preview);};
el('discard').onclick=async()=>{if(preview){await chrome.storage.local.remove(draftKey(preview.id));await refresh();status('후보를 삭제했습니다.');}};
el('save').onclick=async()=>{
  if(!preview)return;
  const candidate=preview,group=el('destination').value;
  const storageKey='item-'+group+'-'+candidate.id;
  const item={id:candidate.id,storageKey,group,original:candidate.src,src:candidate.applied||candidate.src,url:candidate.url,imageUrl:candidate.imageUrl,name:el('name').value.trim()||'선택한 옷',category:el('category').value,color:candidate.color||null,created:Date.now()};
  el('save').disabled=true;
  try{
    await chrome.storage.local.set({[storageKey]:item});
    await chrome.storage.local.remove(draftKey(candidate.id));await refresh();await navigate(group);status('대표 사진을 저장했습니다.');
  }catch{status('저장하지 못했습니다. 저장 공간을 확인하세요.');}
  finally{el('save').disabled=false;}
};
chrome.storage.onChanged.addListener((changes,area)=>{
  const event=changes['selection-'+tabId]?.newValue;
  if(area==='session'&&event){
    if(event.error){status(event.error);return;}
    navigate('pick');refresh(event.id);
  }
  if(area==='local'&&view!=='pick')renderCollection();
});
chrome.tabs.onActivated.addListener(activeTab);
activeTab();refresh();
