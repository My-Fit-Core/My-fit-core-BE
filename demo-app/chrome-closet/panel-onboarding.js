let setupToken=null;
async function setupApi(token,path,method='GET',body) {
  if (!token || (await currentClosetAccount())?.token!==token) throw Error('계정을 다시 확인하세요.');
  const headers={Authorization:'Bearer '+token};
  if (body) headers['Content-Type']='application/json';
  const result=await fetch(new URL('/api/v1'+path,closetAccountPage),{
    method,headers,body:JSON.stringify(body),credentials:'omit',cache:'no-store',redirect:'error',
    signal:AbortSignal.timeout(12000)
  });
  if (!result.ok) throw Error('계정 연결을 확인하고 다시 시도하세요.');
  return result.status===204 ? null : result.json();
}
async function loadPanelStyles() {
  const token=setupToken;
  el('setupStatus').textContent='스타일을 불러오는 중입니다.';
  el('reloadStyles').hidden=true;
  try {
    const {items}=await setupApi(token,'/aesthetics');
    if (setupToken!==token) return;
    if (!items.length) throw Error('스타일 목록이 비어 있습니다.');
    showStyleChoices(items);
    el('setupStatus').textContent='';
  } catch (error) {
    if (setupToken!==token) return;
    el('setupStatus').textContent=error.message;
    el('reloadStyles').hidden=false;
  }
}
function updatePanelOnboarding(token) {
  el('setup').hidden=!token;
  if (token===setupToken) return;
  setupToken=token;
  el('firstStyle').replaceChildren();
  el('extraStyles').replaceChildren();
  el('finish').disabled=true;
  if (token) loadPanelStyles();
}
document.getElementById('reloadStyles').onclick=loadPanelStyles;
document.getElementById('finish').onclick=async()=>{
  const token=setupToken;
  el('finish').disabled=true;
  el('setup').inert=true;
  el('setupStatus').textContent='저장하는 중입니다.';
  try {
    await saveStyleChoices((path,method,body)=>setupApi(token,path,method,body));
    if (!await chrome.runtime.sendMessage({type:'verify-panel-onboarding',token})) throw Error('계정 상태를 확인한 뒤 다시 시도하세요.');
  } catch (error) {
    if (setupToken===token) {el('setupStatus').textContent=error.message;el('finish').disabled=false;}
  } finally {el('setup').inert=false;}
};
