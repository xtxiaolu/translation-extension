document.addEventListener('DOMContentLoaded', () => {
  const engineRadios = document.querySelectorAll('input[name="engine"]');
  const targetLangSelect = document.getElementById('targetLang');
  const sourceLangSelect = document.getElementById('sourceLang');
  const statusMessage = document.getElementById('statusMessage');

  // Load settings
  chrome.storage.sync.get(['engine', 'targetLang', 'sourceLang'], (result) => {
    const engine = result.engine || 'mymemory';
    engineRadios.forEach(r => { r.checked = r.value === engine; });
    if (result.targetLang) targetLangSelect.value = result.targetLang;
    if (result.sourceLang) sourceLangSelect.value = result.sourceLang;
  });

  function showStatus(msg, type = 'info') {
    statusMessage.textContent = msg;
    statusMessage.className = 'status-message ' + type;
    setTimeout(() => { statusMessage.className = 'status-message'; }, 3000);
  }

  async function getCurrentTab() {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    return tab;
  }

  async function sendToContent(action, extra = {}) {
    const tab = await getCurrentTab();
    if (!tab?.id) { showStatus('无法获取当前页面', 'error'); return; }
    try {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ['content.js']
      });
    } catch (e) {}
    return chrome.tabs.sendMessage(tab.id, { action, ...extra });
  }

  function getSelectedEngine() {
    for (const r of engineRadios) if (r.checked) return r.value;
    return 'google_free';
  }

  // Engine change
  engineRadios.forEach(r => {
    r.addEventListener('change', async () => {
      const engine = r.value;
      await chrome.storage.sync.set({ engine });
      await sendToContent('updateSettings', {
        engine,
        targetLang: targetLangSelect.value,
        sourceLang: sourceLangSelect.value
      });
      showStatus('翻译平台已更新', 'success');
    });
  });

  // Target language change
  targetLangSelect.addEventListener('change', async () => {
    const targetLang = targetLangSelect.value;
    await chrome.storage.sync.set({ targetLang });
    await sendToContent('updateSettings', {
      engine: getSelectedEngine(),
      targetLang,
      sourceLang: sourceLangSelect.value
    });
    showStatus('目标语言已更新', 'success');
  });

  // Source language change
  sourceLangSelect.addEventListener('change', async () => {
    const sourceLang = sourceLangSelect.value;
    await chrome.storage.sync.set({ sourceLang });
    await sendToContent('updateSettings', {
      engine: getSelectedEngine(),
      targetLang: targetLangSelect.value,
      sourceLang
    });
    showStatus('翻译语言已更新', 'success');
  });
});
