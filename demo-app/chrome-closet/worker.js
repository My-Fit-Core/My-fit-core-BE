chrome.action.onClicked.addListener(tab => chrome.sidePanel.open({ windowId:tab.windowId }));
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (!sender.tab || message.type !== 'selection') return;
  const key = 'preview-' + sender.tab.id;
  chrome.storage.session.set({ [key]: message.item }).then(
    () => respond(true), () => respond(false)
  );
  return true;
});
chrome.tabs.onRemoved.addListener(id => chrome.storage.session.remove('preview-' + id));
