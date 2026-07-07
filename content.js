(function() {
  'use strict';

  if (window.__BILINGUAL_TRANSLATOR__) return;
  window.__BILINGUAL_TRANSLATOR__ = true;

  // ============ State ============
  const state = {
    engine: 'mymemory',
    apiKey: '',
    targetLang: 'zh-CN',
    sourceLang: 'auto',
    translatedMap: new WeakMap(),
    isTranslating: false
  };

  // Load settings
  chrome.storage.sync.get(['engine', 'apiKey', 'targetLang', 'sourceLang'], (result) => {
    state.engine = result.engine || 'mymemory';
    state.apiKey = result.apiKey || '';
    state.targetLang = result.targetLang || 'zh-CN';
    state.sourceLang = result.sourceLang || 'auto';
  });

  // Listen for messages from popup / floating panel
  chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === 'restoreAll') {
      restoreAll();
      sendResponse({ success: true });
    } else if (request.action === 'updateSettings') {
      state.engine = request.engine || state.engine;
      state.apiKey = request.apiKey || state.apiKey;
      state.targetLang = request.targetLang || state.targetLang;
      state.sourceLang = request.sourceLang || state.sourceLang;
      sendResponse({ success: true });
    } else if (request.action === 'translateAllVisible') {
      translateAllVisible();
      sendResponse({ success: true });
    }
    return true;
  });

  // Listen for postMessage from floating panel
  window.addEventListener('message', (e) => {
    if (!e.data || !e.data.type) return;
    switch (e.data.type) {
      case 'TR_TRANSLATE_ALL_VISIBLE':
        translateAllVisible();
        break;
      case 'TR_RESTORE_ALL':
        restoreAll();
        break;
      case 'TR_UPDATE_SETTINGS':
        if (e.data.settings) {
          state.engine = e.data.settings.engine || state.engine;
          state.targetLang = e.data.settings.targetLang || state.targetLang;
          state.sourceLang = e.data.settings.sourceLang || state.sourceLang;
        }
        break;
    }
  });

  // ============ Page Parsing ============
  const CONTENT_TAGS = new Set([
    'P', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6',
    'LI', 'TD', 'TH', 'BLOCKQUOTE', 'FIGCAPTION'
  ]);

  const IGNORE_TAGS = new Set([
    'SCRIPT', 'STYLE', 'NOSCRIPT', 'CODE', 'PRE',
    'SVG', 'MATH', 'CANVAS', 'VIDEO', 'AUDIO',
    'INPUT', 'TEXTAREA', 'SELECT', 'BUTTON',
    'NAV', 'HEADER', 'FOOTER', 'ASIDE'
  ]);

  function isTranslatable(el) {
    if (!el || el.nodeType !== Node.ELEMENT_NODE) return false;
    if (!CONTENT_TAGS.has(el.tagName)) return false;
    if (IGNORE_TAGS.has(el.tagName)) return false;
    if (el.closest('code, pre, script, style, nav, header, footer, aside, .bilingual-translation-box')) return false;
    if (el.classList.contains('bilingual-clickable')) return false;

    const text = (el.innerText || el.textContent || '').trim();
    const englishChars = text.replace(/[^a-zA-Z]/g, '');
    return text.length >= 15 && englishChars.length >= 10;
  }

  function collectParagraphs() {
    const paragraphs = [];
    const walker = document.createTreeWalker(
      document.body,
      NodeFilter.SHOW_ELEMENT,
      {
        acceptNode: (node) => {
          if (!isTranslatable(node)) return NodeFilter.FILTER_SKIP;
          return NodeFilter.FILTER_ACCEPT;
        }
      }
    );

    const seen = new Set();
    let node;
    while ((node = walker.nextNode())) {
      let parent = node.parentElement;
      let skip = false;
      while (parent) {
        if (seen.has(parent)) { skip = true; break; }
        parent = parent.parentElement;
      }
      if (skip) continue;

      const text = (node.innerText || node.textContent || '').trim().replace(/\s+/g, ' ');
      if (text) {
        seen.add(node);
        paragraphs.push({ element: node, text, tagName: node.tagName.toLowerCase() });
      }
    }
    return paragraphs;
  }

  // ============ Initialize: make paragraphs clickable ============
  function init() {
    const paragraphs = collectParagraphs();
    paragraphs.forEach(p => makeClickable(p.element));
  }

  function makeClickable(element) {
    if (element.dataset.bilingualClickable) return;
    element.dataset.bilingualClickable = 'true';
    element.classList.add('bilingual-clickable');

    element.addEventListener('click', (e) => {
      if (e.target.closest('a')) return;
      e.preventDefault();
      e.stopPropagation();

      const text = (element.innerText || element.textContent || '').trim().replace(/\s+/g, ' ');
      const tagName = element.tagName.toLowerCase();
      handleParagraphClick(element, text, tagName);
    });
  }

  // ============ Click Handler ============
  async function handleParagraphClick(element, text, tagName) {
    const existing = state.translatedMap.get(element);

    if (existing) {
      toggleTranslation(element, existing);
      return;
    }

    element.classList.add('bilingual-translating');

    const translationBox = createTranslationBox(text, tagName);
    element.after(translationBox);

    try {
      const translatedText = await translateSingle(text);
      if (translatedText) {
        state.translatedMap.set(element, {
          translatedText,
          visible: true,
          box: translationBox
        });
        showTranslation(translationBox, translatedText, tagName);
        element.classList.add('bilingual-active');
      } else {
        translationBox.remove();
        showToast('翻译失败，请重试');
      }
    } catch (err) {
      console.error(err);
      translationBox.remove();
      showToast('翻译出错');
    } finally {
      element.classList.remove('bilingual-translating');
    }
  }

  // ============ Translate Single ============
  function translateSingle(text) {
    return new Promise((resolve) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          console.warn('[Content] Translation timeout (8s)');
          resolve(null);
        }
      }, 8000);

      chrome.runtime.sendMessage({
        action: 'translateText',
        text,
        engine: state.engine,
        apiKey: state.apiKey,
        targetLang: state.targetLang,
        sourceLang: state.sourceLang
      }, (response) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (chrome.runtime.lastError) {
          console.error('[Content] sendMessage error:', chrome.runtime.lastError.message);
          resolve(null);
          return;
        }
        if (!response) {
          console.warn('[Content] No response from background');
          resolve(null);
          return;
        }
        if (response.error) {
          console.warn('[Content] Background error:', response.error);
        }
        resolve(response.translatedText || null);
      });
    });
  }

  // ============ Create Translation Box (译文框，不含原文) ============
  function createTranslationBox(originalText, tagName) {
    const box = document.createElement('div');
    box.className = 'bilingual-translation-box bilingual-translation-loading';
    box.dataset.tagName = tagName;

    const translatedDiv = document.createElement('div');
    translatedDiv.className = 'bilingual-box-translated';
    translatedDiv.innerHTML = '<span class="bilingual-loading-spinner"></span> 翻译中...';

    const closeBtn = document.createElement('button');
    closeBtn.className = 'bilingual-box-close';
    closeBtn.title = '关闭译文';
    closeBtn.innerHTML = '&times;';
    closeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      closeTranslationBox(box);
    });

    box.appendChild(closeBtn);
    box.appendChild(translatedDiv);

    return box;
  }

  function showTranslation(box, translatedText, tagName) {
    box.classList.remove('bilingual-translation-loading');
    box.classList.add('bilingual-translation-done');

    const translatedDiv = box.querySelector('.bilingual-box-translated');
    translatedDiv.textContent = translatedText;

    if (tagName.startsWith('h')) {
      translatedDiv.classList.add(`bilingual-t-${tagName}`);
    } else if (tagName === 'blockquote') {
      translatedDiv.classList.add('bilingual-t-blockquote');
    }
  }

  function toggleTranslation(element, existing) {
    existing.visible = !existing.visible;
    const box = existing.box;
    if (existing.visible) {
      box.style.display = 'block';
      box.classList.add('bilingual-translation-visible');
      element.classList.add('bilingual-active');
    } else {
      box.style.display = 'none';
      box.classList.remove('bilingual-translation-visible');
      element.classList.remove('bilingual-active');
    }
  }

  function closeTranslationBox(box) {
    const prevEl = box.previousElementSibling;
    if (prevEl && state.translatedMap.has(prevEl)) {
      state.translatedMap.delete(prevEl);
      prevEl.classList.remove('bilingual-active');
    }
    box.remove();
  }

  // ============ Translate All Visible ============
  async function translateAllVisible() {
    const clickable = document.querySelectorAll('.bilingual-clickable:not(.bilingual-active)');
    const toTranslate = Array.from(clickable).filter(el => {
      const rect = el.getBoundingClientRect();
      return rect.top < window.innerHeight && rect.bottom > 0;
    });

    showToast(`正在翻译 ${toTranslate.length} 个可见段落...`);

    for (const el of toTranslate) {
      const text = (el.innerText || el.textContent || '').trim().replace(/\s+/g, ' ');
      const tagName = el.tagName.toLowerCase();
      await handleParagraphClick(el, text, tagName);
      await new Promise(r => setTimeout(r, 300));
    }

    showToast('可见段落翻译完成');
  }

  // ============ Restore All ============
  function restoreAll() {
    const boxes = document.querySelectorAll('.bilingual-translation-box');
    boxes.forEach(box => {
      const prev = box.previousElementSibling;
      if (prev) {
        prev.classList.remove('bilingual-active', 'bilingual-clickable');
        delete prev.dataset.bilingualClickable;
      }
      box.remove();
    });
    state.translatedMap = new WeakMap();
    init();
    showToast('已恢复原文');
  }

  // ============ Toast ============
  function showToast(message) {
    let toast = document.getElementById('bilingual-toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'bilingual-toast';
      toast.className = 'bilingual-toast';
      document.body.appendChild(toast);
    }
    toast.textContent = message;
    toast.classList.add('bilingual-toast-show');
    clearTimeout(toast._timer);
    toast._timer = setTimeout(() => {
      toast.classList.remove('bilingual-toast-show');
    }, 2500);
  }

  // ============ Start ============
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  // Observe dynamic content
  const observer = new MutationObserver((mutations) => {
    let hasNew = false;
    for (const m of mutations) {
      for (const node of m.addedNodes) {
        if (node.nodeType === Node.ELEMENT_NODE && !node.closest('.bilingual-translation-box, #tr-float-panel, #bilingual-toast')) {
          hasNew = true;
        }
      }
    }
    if (hasNew) {
      clearTimeout(observer._timer);
      observer._timer = setTimeout(init, 1500);
    }
  });
  observer.observe(document.body, { childList: true, subtree: true });
})();