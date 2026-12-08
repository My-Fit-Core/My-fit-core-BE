let listRevision=0,accountCursor=null;
function resetAccountList() {
  ++listRevision;
  accountCursor=null;
  el('remoteRows').replaceChildren();
  el('remoteRows').hidden=true;
  el('nextRows').hidden=true;
}
function accountCard(row,feed) {
  const card=document.createElement('article');
  const title=document.createElement('strong');
  const category={top:'상의',bottom:'하의',outerwear:'아우터',shoes:'신발',bag:'가방',accessory:'액세서리'};
  title.textContent=feed ? row.author?.display_name || '마피코 회원'
    : row.attributes?.name || row.attributes?.subcategory || category[row.attributes?.category] || '옷';
  const photos=feed ? row.media || [] : [row.image];
  for (const photo of photos) {
    if (!photo?.url || !/^https:\/\//.test(photo.url)) continue;
    const img=new Image();
    img.referrerPolicy='no-referrer';img.loading='lazy';img.alt=title.textContent;img.src=photo.url;
    card.append(img);
  }
  card.append(title);
  if (feed && row.caption) {
    const caption=document.createElement('p');caption.textContent=row.caption;card.append(caption);
  }
  return card;
}
async function loadAccountList() {
  const version=++listRevision,feed=view==='feed';
  const rows=el('remoteRows'),button=el('nextRows');
  rows.hidden=false;button.disabled=true;button.hidden=true;
  status('불러오는 중입니다.');
  try {
    const session=await sessionForAction(true);
    const url=new URL('/api/v1/'+(feed?'feed':'garments'),closetAccountPage);
    url.searchParams.set('limit','24');
    if (accountCursor) url.searchParams.set('cursor',accountCursor);
    const response=await fetch(url,{headers:{Authorization:'Bearer '+session.token},
      redirect:'error',cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(12000)});
    if (!response.ok) throw Error();
    const page=await response.json();
    if (version!==listRevision || signedInOwner!==session.owner) return;
    rows.append(...page.items.map(item=>accountCard(item,feed)));
    accountCursor=page.next_cursor;
    button.hidden=!accountCursor;button.textContent='더 보기';
    if (!feed && !rows.childElementCount) {
      const pick=document.createElement('button');
      pick.className='primary';pick.textContent='상품 사진 고르기';
      pick.onclick=()=>startPicker('owned');
      rows.append(pick);
      status('이 계정에 등록한 옷이 없습니다.');
    } else status(rows.childElementCount?'':'아직 공개된 게시물이 없습니다.');
  } catch {
    if(version!==listRevision)return;
    button.hidden=false;button.textContent='다시 불러오기';
    status('목록을 불러오지 못했습니다.');
  } finally {if(version===listRevision)button.disabled=false;}
}
document.getElementById('nextRows').onclick=loadAccountList;
