const el = id => document.getElementById(id);
const labels = { owned: '옷장', wish: '위시리스트' };
const key = 'mafico.web-closet.side.v1';
const original = 'web-closet-assets/original.jpg';
const clean = 'web-closet-assets/clean.jpg';
let saved = {};
try {
  saved = JSON.parse(localStorage.getItem(key)) || {};
  const legacy = localStorage.getItem('mafico.web-closet.review.v1');
  if (!saved.owned && ['clean', 'original'].includes(legacy)) saved.owned = legacy;
} catch { /* 저장소에 접근할 수 없어도 사진을 고를 수 있다. */ }
let picking = false;
let draft;
function sample() {
  return { name: '후드 퀼팅 패딩', category: '패딩', color: '#d2a023', group: 'owned', photo: 'original' };
}
function imageOf(item) { return item.photo === 'clean' ? clean : original; }
function message(text) { el('status').textContent = text; }
function selectMode(active) {
  picking = active;
  document.body.classList.toggle('picking', active);
  el('start').querySelector('span').textContent = active ? '선택 취소' : '상품 사진 고르기';
  message(active ? '쇼핑 페이지에서 패딩 사진을 누르세요.' : '');
}
function showDraft() {
  el('preview').hidden = !draft;
  el('emptyHint').hidden = Boolean(draft);
  el('review').hidden = true;
  if (!draft) return;
  el('photo').src = imageOf(draft);
  el('compareOriginal').src = original;
  el('revert').hidden = draft.photo !== 'clean';
  el('name').value = draft.name;
  el('category').value = draft.category;
  el('color').value = draft.color;
  el('destination').value = draft.group;
  el('sourceNote').textContent = '시연용 상품 사진';
}
function store(next) {
  try {
    localStorage.setItem(key, JSON.stringify(next));
    saved = next;
    return true;
  } catch { message('저장하지 못했습니다. 브라우저의 저장 공간을 확인하세요.'); return false; }
}
function navigate(view) {
  selectMode(false);
  el('pick').hidden = view !== 'pick';
  el('collection').hidden = view === 'pick';
  for (const button of document.querySelectorAll('[data-view]')) button.setAttribute('aria-pressed', String(button.dataset.view === view));
  document.querySelector('.pages').scrollTop = 0;
  if (view === 'pick') return;
  const record = saved[view];
  el('heading').textContent = labels[view] + ' · ' + (record ? 1 : 0);
  el('items').replaceChildren();
  if (!record) {
    const empty = document.createElement('p');
    empty.className = 'empty-list';
    empty.textContent = '아직 담은 옷이 없어요.';
    el('items').append(empty);
    return;
  }
  const item = typeof record === 'string' ? { ...sample(), photo: record } : record;
  const tile = document.createElement('article');
  const photo = new Image();
  photo.src = imageOf(item);
  photo.alt = item.name;
  const title = document.createElement('strong');
  title.textContent = item.name;
  const category = document.createElement('small');
  category.textContent = item.category;
  tile.append(photo, title, category);
  if (item.photo === 'clean') {
    const restore = document.createElement('button');
    restore.textContent = '원본으로 복원';
    restore.onclick = () => {
      if (store({ ...saved, [view]: { ...item, photo: 'original' } })) navigate(view);
    };
    tile.append(restore);
  }
  el('items').append(tile);
}
for (const button of document.querySelectorAll('[data-view]')) button.onclick = () => navigate(button.dataset.view);
el('start').onclick = () => {
  selectMode(!picking);
  if (picking) el('product').focus();
};
window.addEventListener('keydown', event => {
  if (event.key === 'Escape' && picking) { selectMode(false); el('start').focus(); }
  else if (event.key === 'Escape' && !el('pick').hidden && !el('review').hidden) el('dismiss').click();
});
el('product').onclick = () => {
  if (!picking) { message('수집 화면에서 상품 사진 고르기를 누르세요.'); return; }
  selectMode(false);
  draft ??= sample();
  showDraft();
  el('extract').focus();
};
for (const [id, field] of [['name','name'], ['category','category'], ['color','color'], ['destination','group']]) {
  el(id).oninput = () => { if (draft) draft[field] = el(id).value; };
}
el('extract').onclick = () => {
  el('pieces').replaceChildren(new Option('패딩', 'coat'));
  el('review').hidden = false;
  el('result').src = clean;
  message('시연용으로 준비한 추출 결과입니다.');
  el('pieces').focus();
};
el('dismiss').onclick = () => {
  el('review').hidden = true;
  message('현재 대표 사진을 유지합니다.');
  el('extract').focus();
};
el('use').onclick = () => {
  draft.photo = 'clean';
  showDraft();
  message('추출 결과를 대표 사진으로 적용했습니다.');
  el('save').focus();
};
el('revert').onclick = () => { draft.photo = 'original'; showDraft(); message('원본을 복원했습니다.'); };
el('discard').onclick = () => { draft = null; showDraft(); el('start').focus(); message('후보를 삭제했습니다.'); };
el('save').onclick = () => {
  const group = draft.group;
  if (!store({ ...saved, [group]: { ...draft, name: draft.name.trim() || '선택한 옷' } })) return;
  draft = null;
  showDraft();
  navigate(group);
  message('대표 사진을 저장했습니다.');
};
navigate('pick');

if (new URLSearchParams(location.search).get('view') === 'edit') {
  draft = sample();
  showDraft();
}
