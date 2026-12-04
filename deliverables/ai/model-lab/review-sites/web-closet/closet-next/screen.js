const el = id => document.getElementById(id);
const products = {
  coat: { name: '후드 퀼팅 패딩', image: '../web-closet-assets/original.jpg', clean: '../web-closet-assets/clean.jpg', category: '아우터', type: '패딩', color: '노랑', seasons: ['겨울'], uses: ['데일리'], pattern: '무지', detail: '후드, 퀼팅' },
  shirt: { name: '체크 셔츠', image: 'check-shirt.webp', category: '상의', type: '셔츠', color: '파랑', pattern: '체크' },
  bag: { name: '네이비 백팩', image: 'navy-bag.webp', category: '가방', type: '백팩', color: '네이비' }
};
const tabs = { queue:'수집', owned:'옷장', wish:'위시리스트', mix:'코디' };
const storageKey = 'mafico.web-closet.feature-preview.v1';
function sample(id) { return { ...structuredClone(products[id]), id, applied:false }; }
function initial() { return { drafts:{}, owned:{shirt:sample('shirt')}, wish:{}, outfits:[] }; }
let data;
try { data = JSON.parse(localStorage.getItem(storageKey)) || initial(); } catch { data = initial(); }
let view = 'queue', editing = null, origin, compare = false;
const checked = new Set(), outfit = new Set();
const panel = el('screen');
function msg(text) { el('status').textContent = text; }
function commit(change) {
  const next = structuredClone(data);
  change(next);
  try { localStorage.setItem(storageKey, JSON.stringify(next)); data = next; return true; }
  catch { msg('저장 공간을 확인한 뒤 다시 시도하세요.'); return false; }
}
function node(tag, text, cls) {
  const n = document.createElement(tag);
  if (text !== undefined) n.textContent = text;
  if (cls) n.className = cls;
  return n;
}
function button(label, run, cls) {
  const b = node('button', label, cls); b.type = 'button'; b.onclick = run; return b;
}
function photo(item, cls) {
  const img = node('img', undefined, cls);
  img.src = item.applied && item.clean ? item.clean : item.image; img.alt = item.name;
  return img;
}
function choose(id) {
  if (!Object.hasOwn(products,id)) return;
  if (editing) { msg('현재 편집을 확인하거나 취소한 뒤 사진을 추가하세요.'); return; }
  if (!data.drafts[id] && !commit(s => {s.drafts[id] = sample(id);})) return;
  view = 'queue'; checked.add(id); render(); msg('등록 후보에 담았습니다.');
}
for (const [id,item] of Object.entries(products)) {
  const b = button('', () => choose(id), 'product');
  b.append(photo(item), node('span',item.name)); b.draggable = true;
  b.ondragstart = e => e.dataTransfer.setData('text/plain', id);
  el('catalog').append(b);
}
function addTab(key) {
  const b = button(tabs[key], () => {
    if (editing) { msg('편집을 확인하거나 취소한 뒤 메뉴를 이동하세요.'); return; }
    view = key; render(); msg('');
  });
  b.dataset.tab = key; document.querySelector('nav').append(b);
}
Object.keys(tabs).forEach(addTab);
function tile(item, run) {
  const b = button('', run, 'tile');
  b.append(photo(item), node('strong',item.name), node('small',item.type || item.category)); return b;
}
function openItem(item, location) {
  origin = location; editing = structuredClone(item); compare = false; render(); msg(''); panel.scrollTop = 0;
}
function render() {
  document.querySelectorAll('nav button').forEach(b=>b.setAttribute('aria-pressed', String(b.dataset.tab === view)));
  panel.replaceChildren();
  if (editing) drawEditor();
  else if (view === 'queue') drawQueue();
  else if (view === 'mix') drawMix();
  else drawCollection();
}
function checkBox(label, selected, update) {
  const input = node('input'); input.type = 'checkbox'; input.checked = selected;
  input.setAttribute('aria-label', label); input.onchange = () => update(input.checked); return input;
}
let destination = 'owned';
function drawQueue() {
  const drafts = Object.values(data.drafts);
  panel.append(node('h1','등록 후보'));
  const drop = node('div','상품 사진을 누르거나 여기로 끌어오세요.','drop');
  drop.ondragover = e => { e.preventDefault(); drop.classList.add('over'); };
  drop.ondragleave = () => drop.classList.remove('over');
  drop.ondrop = e => {e.preventDefault(); drop.classList.remove('over'); choose(e.dataTransfer.getData('text/plain'));};
  panel.append(drop);
  if (!drafts.length) return;
  const all = node('label',undefined,'actions');
  const allInput = checkBox('전체 선택', checked.size === drafts.length, on => {
    checked.clear(); if(on) drafts.forEach(d=>checked.add(d.id)); render();
  });
  allInput.indeterminate = checked.size > 0 && checked.size < drafts.length;
  all.append(allInput, '전체 선택');panel.append(all);
  drafts.forEach(item => {
    const row = node('div',undefined,'row');
    const box = checkBox(item.name+' 선택',checked.has(item.id),on=>{
      if(on) checked.add(item.id); else checked.delete(item.id); render();
    });
    const edit = button(item.name,()=>openItem(item,'drafts'));
    edit.append(node('small',[item.type,...(item.seasons || [])].filter(Boolean).join(' · ')));
    row.append(box,photo(item),edit);panel.append(row);
  });
  const bar = node('div',undefined,'batch'), select = node('select');
  select.setAttribute('aria-label','선택한 옷 저장 위치');
  ['owned','wish'].forEach(k=>select.add(new Option(tabs[k],k)));
  select.value = destination; select.onchange = ()=>{destination=select.value;};
  function batch(save) {
    const ids = [...checked];
    if(!commit(s=>ids.forEach(id=>{
      if(save) s[destination][id] = s.drafts[id];
      delete s.drafts[id];
    }))) return;
    checked.clear();render();msg(ids.length+'개 후보를 '+(save?tabs[destination]+'에 저장했습니다.':'삭제했습니다.'));
  }
  const save = button(checked.size+'개 저장',()=>batch(true),'primary');
  const discard = button('선택 삭제',()=>batch(false));save.disabled = discard.disabled = !checked.size;
  bar.append(select,save,discard);panel.append(bar);
}
function field(parent,key,label,type='text',values) {
  const wrap=node('label',undefined,'field');wrap.append(label);
  const input=node(values?'select':'input');
  if(values) {input.add(new Option('미지정',''));values.forEach(v=>input.add(new Option(v,v)));}
  else {input.type=type;input.maxLength=type==='url'?2048:160;}
  if(type==='number') {input.min=0;input.step='any';}
  input.name=key;input.value=editing[key]??'';
  if(key==='name')input.required=true;
  input.oninput=()=>{input.setCustomValidity('');editing[key]=input.value;};
  wrap.append(input);parent.append(wrap);
}
function multi(parent,key,label,values){
  const group=node('fieldset',undefined,'multi');group.append(node('legend',label));
  values.forEach(v=>{
    const option=node('label');option.append(checkBox(label+' '+v,(editing[key]||[]).includes(v),on=>{
      const set=new Set(editing[key]||[]);if(on)set.add(v);else set.delete(v);editing[key]=[...set];
    }),v);group.append(option);
  });parent.append(group);
}
function fold(form,label){const d=node('details');d.append(node('summary',label));form.append(d);return d;}
function drawEditor(){
  panel.append(node('h1',origin==='drafts'?'옷 편집':'저장한 옷'));
  const media=node('section',undefined,'group');
  function drawMedia(){
    media.replaceChildren();
    if(compare) {
      const pair=node('div',undefined,'comparison');
      for(const [applied,caption] of [[false,'원본'],[true,'정리 결과 예시']]){
        const f=node('figure');f.append(photo({...editing,applied}),node('figcaption',caption));pair.append(f);
      }
      const cmds=node('div',undefined,'actions');
      cmds.append(button('결과 적용',()=>{editing.applied=true;compare=false;drawMedia();},'primary'),button('취소',()=>{compare=false;drawMedia();}));media.append(pair,cmds);
    } else {
      media.append(photo(editing,'hero'));const cmds=node('div',undefined,'actions');
      if(editing.clean)cmds.append(button('사진 정리',()=>{compare=true;drawMedia();}));
      if(editing.applied)cmds.append(button('원본 복원',()=>{editing.applied=false;drawMedia();}));
      media.append(cmds);
    }
  }
  panel.append(media,node('p','사진과 분류는 시연용 예시입니다.','muted'));drawMedia();
  const form=node('form');form.noValidate=true;panel.append(form);
  field(form,'name','옷 이름');
  const style=fold(form,'분류와 착용 정보');
  field(style,'category','대분류','text',['상의','하의','아우터','원피스','가방','신발','기타']);
  field(style,'type','세분류');field(style,'subtype','타입');field(style,'color','색상');
  field(style,'rating','내 평가','text',['1','2','3','4','5']);
  multi(style,'seasons','계절',['봄','여름','가을','겨울']);
  multi(style,'uses','착용 상황',['데일리','직장','데이트','경조사','여행','홈웨어','파티','운동','특별한 날','학교','비치웨어','기타']);
  const textile=fold(form,'소재와 디자인');
  for(const [k,l] of Object.entries({material:'소재',pattern:'패턴',size:'사이즈',style:'스타일',neck:'목선',sleeve:'소매',length:'기장',detail:'디테일'}))field(textile,k,l);
  const order=fold(form,'브랜드와 구매 정보');
  field(order,'brand','브랜드');field(order,'price','가격(원)','number');field(order,'date','구매일','date');field(order,'url','구매 링크','url');field(order,'code','상품 코드');
  function close(){editing=null;compare=false;render();panel.scrollTop=0;}
  const apply=button('편집 확인',()=>{},'primary');apply.type='submit';
  const bar=node('div',undefined,'actions');bar.append(apply,button('편집 취소',()=>{close();msg('변경을 취소했습니다.');}));form.append(bar);
  form.onsubmit=e=>{
    e.preventDefault();
    const url=form.elements.url;
    if(url.value && !/^https?:\/\//i.test(url.value))url.setCustomValidity('http 또는 https 주소를 입력하세요.');
    if(!editing.name.trim())form.elements.name.setCustomValidity('옷 이름을 입력하세요.');
    const invalid=form.querySelector(':invalid');
    if(invalid){const disclosure=invalid.closest('details');if(disclosure)disclosure.open=true;invalid.reportValidity();return;}
    if(!commit(s=>{s[origin][editing.id]={...editing,name:editing.name.trim()};}))return;
    close();msg('편집 내용을 반영했습니다.');
  };
}
function drawCollection(){
  const list=Object.values(data[view]);panel.append(node('h1',tabs[view]+' · '+list.length));
  if(!list.length)panel.append(node('p','수집 화면에서 옷을 선택해 저장하세요.','muted'));
  const grid=node('div',undefined,'tiles');list.forEach(i=>grid.append(tile(i,()=>openItem(i,view))));panel.append(grid);
}
function drawMix(){
  panel.append(node('h1','코디 만들기'),node('p','보관한 옷을 두 벌 이상 고르세요.','muted'));
  const available=new Map();
  for(const group of ['owned','wish']){
    const list=Object.values(data[group]); if(!list.length)continue;
    panel.append(node('h3',tabs[group]));const grid=node('div',undefined,'tiles');
    list.forEach(item=>{
      available.set(item.id,item);
      const b=tile(item,()=>{if(outfit.has(item.id))outfit.delete(item.id);else outfit.add(item.id);render();});
      b.setAttribute('aria-pressed',String(outfit.has(item.id)));grid.append(b);
    });panel.append(grid);
  }
  const save=button('코디 저장',()=>{
    const items=[...outfit].map(id=>available.get(id));
    if(!commit(s=>s.outfits.push(items)))return;
    outfit.clear();render();msg('코디를 저장했습니다.');
  },'primary');save.disabled=outfit.size<2;panel.append(save);
  data.outfits.forEach((items,i)=>{
    panel.append(node('h3','저장한 코디 '+(i+1)));const row=node('div',undefined,'outfit');
    items.forEach(item=>{const f=node('figure');f.append(photo(item),node('figcaption',item.name));row.append(f);});panel.append(row);
  });
}
render();
