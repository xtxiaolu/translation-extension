chrome.runtime.onInstalled.addListener(() => {
  console.log('[BilingualTranslator] Extension installed.');
  chrome.storage.sync.set({
    engine: 'mymemory',  // MyMemory 默认，在当前网络最稳定
    targetLang: 'zh-CN',
    sourceLang: 'auto'
  });
});

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'translateText') {
    handleTranslate(request)
      .then(result => sendResponse({ translatedText: result }))
      .catch(err => {
        console.error('[Background] Translation error:', err);
        sendResponse({ translatedText: null, error: err.message });
      });
    return true;
  }

  if (request.action === 'openPopup') {
    sendResponse({ success: true });
    return true;
  }
});

async function handleTranslate(request) {
  const { text, engine, apiKey, targetLang, sourceLang } = request;

  // 多平台自动降级
  const engines = engine === 'auto'
    ? ['mymemory', 'libre', 'google_free']
    : [engine, 'mymemory', 'libre', 'google_free'];

  for (const eng of [...new Set(engines)]) {
    try {
      let result = null;
      switch (eng) {
        case 'google_free':
          result = await translateWithGoogleFree(text, targetLang, sourceLang);
          break;
        case 'libre':
          result = await translateWithLibre(text, targetLang, sourceLang);
          break;
        case 'mymemory':
        default:
          result = await translateWithMyMemory(text, targetLang, sourceLang);
          break;
      }
      if (result && result.trim()) {
        console.log(`[Background] Translation success via ${eng}:`, result.substring(0, 50));
        return result;
      }
    } catch (err) {
      console.warn(`[Background] ${eng} failed:`, err.message);
    }
  }

  throw new Error('所有翻译平台均不可用');
}

// ============ Google Free Translation ============
async function translateWithGoogleFree(text, targetLang = 'zh-CN', sourceLang = 'auto') {
  try {
    const sl = sourceLang === 'auto' ? 'auto' : sourceLang;
    const encodedText = encodeURIComponent(text);
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${sl}&tl=${targetLang}&dt=t&q=${encodedText}`;
    const response = await fetch(url, { method: 'GET' });
    if (!response.ok) {
      console.warn('[GoogleFree] HTTP', response.status);
      return null;
    }
    const data = await response.json();
    let translated = '';
    if (data && data[0]) {
      translated = data[0].map(item => item[0]).join('');
    }
    return translated || text;
  } catch (err) {
    console.error('[GoogleFree] Error:', err.message);
    return null;
  }
}

// ============ LibreTranslate ============
async function translateWithLibre(text, targetLang = 'zh', sourceLang = 'auto') {
  try {
    const sl = sourceLang === 'auto' ? 'en' : sourceLang;
    const tLang = targetLang.split('-')[0];
    const response = await fetch('https://libretranslate.com/translate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ q: text, source: sl, target: tLang })
    });
    if (!response.ok) {
      console.warn('[LibreTranslate] HTTP', response.status);
      return null;
    }
    const data = await response.json();
    return data.translatedText || null;
  } catch (err) {
    console.error('[LibreTranslate] Error:', err.message);
    return null;
  }
}

// ============ MyMemory ============
async function translateWithMyMemory(text, targetLang = 'zh-CN', sourceLang = 'auto') {
  try {
    const sl = sourceLang === 'auto' ? 'en' : sourceLang;
    const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=${sl}|${targetLang}`;
    const response = await fetch(url);
    if (!response.ok) {
      console.warn('[MyMemory] HTTP', response.status);
      return null;
    }
    const data = await response.json();
    if (data.responseStatus === 200 && data.responseData?.translatedText) {
      return data.responseData.translatedText;
    }
    console.warn('[MyMemory] API response:', data.responseStatus, data.responseDetails);
    return null;
  } catch (err) {
    console.error('[MyMemory] Error:', err.message);
    return null;
  }
}
