const el = id => document.getElementById(id);
const labels = {owned:'옷장',wish:'위시리스트'};
let view = 'pick';
let tabId;
let preview = null;
let sequence = 0;
const status = text => { el('status').textContent = text; };

function showPreview(item) {
  preview = item;
  el('preview').hidden = !item;
  el('emptyHint').hidden = Boolean(item);
  if (item) {
    el('photo').src = item.src;
    el('name').value = item.name;
    el('destination').value = 'wish';
  } else {
    el('photo').removeAttribute('src');
  }
}
async function syncTab() {
  const seq = ++sequence;
  const [tab] = await chrome.tabs.query({active:true,currentWindow:true});
  if (seq !== sequence) return;
  tabId = tab?.id;
  const key = 'preview-' + tabId;
  const state = await chrome.storage.session.get(key);
  if (seq === sequence) showPreview(state[key]);
}
async function renderCollection() {
  const items = Object.entries(await chrome.storage.local.get(null))
    .filter(([key,item]) => key.startsWith('item-') && item.group === view)
    .map(([,item]) => item).sort((a,b) => b.created-a.created);
  const list = el('items');
  list.replaceChildren();
  el('heading').textContent = labels[view] + ' · ' + items.length;
  if (!items.length) list.textContent = '아직 담은 옷이 없어요.';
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
    list.append(card);
  }
}
async function navigate(next) {
  view = next;
  for (const button of document.querySelectorAll('[data-view]')) {
    button.setAttribute('aria-pressed',String(button.dataset.view === next));
  }
  el('pick').hidden = next !== 'pick';
  el('collection').hidden = next === 'pick';
  status('');
  if (next !== 'pick') await renderCollection();
}
document.querySelectorAll('[data-view]').forEach(button => {
  button.onclick = () => navigate(button.dataset.view);
});
el('start').onclick = async () => {
  try {
    await syncTab();
    await chrome.scripting.executeScript({target:{tabId},files:['pick.js']});
    status('페이지에서 옷 사진을 클릭하세요. Esc로 취소할 수 있어요.');
  } catch {
    status('일반 웹페이지에서 확장 아이콘을 다시 누르세요. 크롬 설정과 웹스토어에서는 이미지를 선택할 수 없어요.');
  }
};
el('save').onclick = async () => {
  if (!preview) return;
  el('save').disabled = true;
  const key = 'preview-' + tabId;
  const group = el('destination').value;
  const item = {...preview,name:el('name').value.trim() || preview.name,group,created:Date.now()};
  try {
    await chrome.storage.local.set({['item-'+crypto.randomUUID()]:item});
    await chrome.storage.session.remove(key);
    await navigate(group);
    status(labels[group]+'에 담았어요.');
  } catch {status('저장하지 못했어요. 브라우저 저장 공간을 확인해 주세요.');}
  finally {el('save').disabled = false;}
};
chrome.storage.onChanged.addListener((changes,area) => {
  const key = 'preview-' + tabId;
  if (area === 'session' && key in changes) {
    const item = changes[key].newValue;
    showPreview(item);
    if (item) navigate('pick');
    else status('');
  }
  if (area === 'local' && view !== 'pick') renderCollection();
});
chrome.tabs.onActivated.addListener(() => {status('');syncTab();});
syncTab();
