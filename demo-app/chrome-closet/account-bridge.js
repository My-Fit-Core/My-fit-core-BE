if (location.origin + location.pathname === closetAccountPage) {
  function syncAccount() {
    let session;
    try { session=JSON.parse(localStorage.getItem('mafico-web-closet-auth')); } catch {}
    chrome.runtime.sendMessage({
      type:'account-session', token:session?.access_token || null, expiresAt:session?.expires_at || 0
    }).catch(()=>{});
  }
  window.addEventListener('mafico-auth-change',syncAccount);
  window.addEventListener('storage',e=>{if (!e.key || e.key==='mafico-web-closet-auth') syncAccount();});
  syncAccount();
}
