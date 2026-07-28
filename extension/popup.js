// popup.js — simple UI to toggle auto-verify and save pairing code

document.addEventListener('DOMContentLoaded', () => {
  const autoVerifyEl = document.getElementById('autoVerify');
  const signInBtn = document.getElementById('signIn');
  const pairingInput = document.getElementById('pairing');
  const savePairingBtn = document.getElementById('savePairing');
  const openInboxBtn = document.getElementById('openInbox');

  // load settings
  chrome.storage.sync.get(['autoVerify','pairingCode'], (items) => {
    autoVerifyEl.checked = items.autoVerify !== false; // default true
    pairingInput.value = items.pairingCode || '';
  });

  autoVerifyEl.addEventListener('change', () => {
    chrome.storage.sync.set({ autoVerify: autoVerifyEl.checked });
  });

  signInBtn.addEventListener('click', () => {
    // open sign-in page in a new tab
    chrome.tabs.create({ url: 'http://localhost:3000/signin' });
  });

  openInboxBtn.addEventListener('click', () => {
    chrome.tabs.create({ url: 'http://localhost:3000/signin' });
  });

  savePairingBtn.addEventListener('click', () => {
    const code = pairingInput.value.trim();
    if (!code) return;
    chrome.storage.sync.set({ pairingCode: code }, () => {
      alert('Pairing code saved. The extension will use this to call the API.');
    });
  });
});
