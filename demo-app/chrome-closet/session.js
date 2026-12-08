const closetSessionKey='closet-account-session';
async function currentClosetAccount() {
  const record=(await chrome.storage.session.get(closetSessionKey))[closetSessionKey];
  return record?.expiresAt > Date.now()/1000 ? record : null;
}
async function currentClosetSession() {
  const account=await currentClosetAccount();
  return account?.owner ? account : null;
}
async function checkClosetToken(token) {
  const response=await fetch(closetSessionApi,{
    headers:{Authorization:'Bearer '+token},cache:'no-store',credentials:'omit',
    redirect:'error',signal:AbortSignal.timeout(8000)
  });
  if (!response.ok) {
    const error=Error(response.status===401?'다시 로그인하세요.':response.status===403?'모바일에서 가입과 추구미 설정을 마치세요.':'계정 연결을 확인하세요.');
    error.status=response.status;
    if (response.status===403) error.code=(await response.json()).error?.code;
    throw error;
  }
  const {id}=await response.json();
  if (typeof id!=='string' || !id) throw Error('계정을 확인하지 못했습니다.');
  return id;
}
