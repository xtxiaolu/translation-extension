(function() {
  'use strict';

  const SVG_ICONS = {
    translate: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 8l6 6"/><path d="M4 14l6-6 2-3"/><path d="M2 5h12"/><path d="M7 2h1"/><path d="M22 22l-5-10-5 10"/><path d="M14 18h6"/></svg>',
    restore: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 12"/><path d="M3 3v9h9"/></svg>',
    settings: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>'
  };

  class FloatingPanel {
    constructor() {
      this.isTranslating = false;
      this.settings = {
        engine: 'mymemory',
        targetLang: 'zh-CN',
        sourceLang: 'auto'
      };
      this.panel = null;
      this.translateBtn = null;
      this.restoreBtn = null;
      this.dragState = { isDragging: false, startY: 0, startTop: 0 };
      this.init();
    }

    async init() {
      await this.loadSettings();
      this.createPanel();
      this.bindEvents();
      this.setupDrag();
    }

    async loadSettings() {
      try {
        const result = await chrome.storage?.sync?.get(['engine', 'targetLang', 'sourceLang']);
        if (result) {
          this.settings.engine = result.engine || 'mymemory';
          this.settings.targetLang = result.targetLang || 'zh-CN';
          this.settings.sourceLang = result.sourceLang || 'auto';
        }
      } catch (e) {
        console.log('Using default settings');
      }
    }

    async saveSettings() {
      try {
        await chrome.storage?.sync?.set({ ...this.settings });
      } catch (e) {
        console.log('Could not save settings');
      }
    }

    createPanel() {
      if (document.getElementById('tr-float-panel')) return;

      const panel = document.createElement('div');
      panel.id = 'tr-float-panel';
      panel.className = 'tr-float-panel';
      panel.style.top = '120px';

      panel.innerHTML = `
        <div class="tr-float-default" id="tr-float-default">
          <span class="tr-icon-text">A文</span>
        </div>
        <div class="tr-float-expanded" id="tr-float-expanded">
          <div class="tr-float-header" id="tr-drag-handle">A文</div>
          <button class="tr-float-btn" id="tr-btn-translate" title="翻译">
            ${SVG_ICONS.translate}
            <span class="tr-tooltip">翻译</span>
          </button>
          <button class="tr-float-btn" id="tr-btn-restore" title="恢复">
            ${SVG_ICONS.restore}
            <span class="tr-tooltip">恢复</span>
          </button>
          <div class="tr-float-divider"></div>
          <button class="tr-float-btn" id="tr-btn-settings" title="设置">
            ${SVG_ICONS.settings}
            <span class="tr-tooltip">设置</span>
          </button>
        </div>
      `;

      document.body.appendChild(panel);
      this.panel = panel;
      this.translateBtn = panel.querySelector('#tr-btn-translate');
      this.restoreBtn = panel.querySelector('#tr-btn-restore');
    }

    bindEvents() {
      if (!this.panel) return;

      this.translateBtn.addEventListener('click', () => {
        this.translateAll();
      });

      this.restoreBtn.addEventListener('click', () => {
        this.restoreAll();
      });

      this.panel.querySelector('#tr-btn-settings').addEventListener('click', () => {
        this.openSettings();
      });
    }

    setupDrag() {
      if (!this.panel) return;
      const defaultEl = this.panel.querySelector('#tr-float-default');
      const handle = this.panel.querySelector('#tr-drag-handle');

      const startDrag = (e) => {
        this.dragState.isDragging = true;
        this.dragState.startY = e.clientY || e.touches?.[0]?.clientY;
        const rect = this.panel.getBoundingClientRect();
        this.dragState.startTop = rect.top;
        document.body.style.cursor = 'grabbing';
      };

      const onMove = (e) => {
        if (!this.dragState.isDragging) return;
        const clientY = e.clientY || e.touches?.[0]?.clientY;
        const dy = clientY - this.dragState.startY;
        const newTop = this.dragState.startTop + dy;
        const maxTop = window.innerHeight - 60;
        const clampedTop = Math.max(0, Math.min(newTop, maxTop));
        this.panel.style.top = clampedTop + 'px';
      };

      const endDrag = () => {
        if (!this.dragState.isDragging) return;
        this.dragState.isDragging = false;
        document.body.style.cursor = '';
      };

      defaultEl.addEventListener('mousedown', startDrag);
      handle.addEventListener('mousedown', startDrag);
      document.addEventListener('mousemove', onMove);
      document.addEventListener('mouseup', endDrag);
    }

    translateAll() {
      this.isTranslating = true;
      this.translateBtn.classList.add('active');
      window.postMessage({ type: 'TR_TRANSLATE_ALL_VISIBLE' }, '*');
      this.showToast('正在翻译所有可见段落...');
    }

    restoreAll() {
      this.isTranslating = false;
      this.translateBtn.classList.remove('active');
      window.postMessage({ type: 'TR_RESTORE_ALL' }, '*');
      this.showToast('已恢复原文');
    }

    openSettings() {
      if (document.getElementById('tr-settings-modal')) return;

      const overlay = document.createElement('div');
      overlay.className = 'tr-settings-modal-overlay';
      overlay.id = 'tr-settings-overlay';

      const modal = document.createElement('div');
      modal.className = 'tr-settings-modal';
      modal.id = 'tr-settings-modal';

      const engines = [
        { value: 'mymemory', name: 'MyMemory（免费）', desc: '有每日使用限制，当前最稳定' },
        { value: 'google_free', name: 'Google 翻译（免费）', desc: '无需配置，部分网络不可用' },
        { value: 'libre', name: 'LibreTranslate（免费）', desc: '开源翻译服务' }
      ];

      const targetLangs = [
        { value: 'zh-CN', label: '中文（简体）' },
        { value: 'zh-TW', label: '中文（繁体）' },
        { value: 'en', label: '英语' },
        { value: 'ja', label: '日语' },
        { value: 'ko', label: '韩语' },
        { value: 'fr', label: '法语' },
        { value: 'de', label: '德语' },
        { value: 'es', label: '西班牙语' },
        { value: 'ru', label: '俄语' }
      ];

      const sourceLangs = [
        { value: 'auto', label: '自动检测' },
        { value: 'en', label: '英语' },
        { value: 'zh-CN', label: '中文' },
        { value: 'ja', label: '日语' },
        { value: 'ko', label: '韩语' },
        { value: 'fr', label: '法语' },
        { value: 'de', label: '德语' },
        { value: 'es', label: '西班牙语' },
        { value: 'ru', label: '俄语' }
      ];

      modal.innerHTML = `
        <div class="tr-modal-header">
          <span class="tr-modal-title">翻译设置</span>
          <button class="tr-modal-close" id="tr-modal-close">&times;</button>
        </div>
        <div class="tr-modal-section">
          <span class="tr-modal-label">翻译平台</span>
          <div class="tr-modal-options" id="tr-engine-options">
            ${engines.map(e => `
              <label class="tr-modal-option ${this.settings.engine === e.value ? 'selected' : ''}" data-value="${e.value}">
                <input type="radio" name="tr-engine" value="${e.value}" ${this.settings.engine === e.value ? 'checked' : ''}>
                <span class="opt-name">${e.name}</span>
                <span class="opt-desc">${e.desc}</span>
              </label>
            `).join('')}
          </div>
        </div>
        <div class="tr-modal-section">
          <span class="tr-modal-label">译文语言（翻译结果）</span>
          <select class="tr-modal-select" id="tr-target-lang">
            ${targetLangs.map(l => `<option value="${l.value}" ${this.settings.targetLang === l.value ? 'selected' : ''}>${l.label}</option>`).join('')}
          </select>
        </div>
        <div class="tr-modal-section">
          <span class="tr-modal-label">原文语言（需要翻译的内容）</span>
          <select class="tr-modal-select" id="tr-source-lang">
            ${sourceLangs.map(l => `<option value="${l.value}" ${this.settings.sourceLang === l.value ? 'selected' : ''}>${l.label}</option>`).join('')}
          </select>
        </div>
        <div class="tr-modal-status" id="tr-modal-status"></div>
      `;

      document.body.appendChild(overlay);
      document.body.appendChild(modal);

      requestAnimationFrame(() => {
        overlay.classList.add('show');
        modal.classList.add('show');
      });

      const closeModal = () => {
        overlay.classList.remove('show');
        modal.classList.remove('show');
        setTimeout(() => {
          overlay.remove();
          modal.remove();
        }, 300);
      };

      overlay.addEventListener('click', closeModal);
      modal.querySelector('#tr-modal-close').addEventListener('click', closeModal);

      modal.querySelectorAll('#tr-engine-options .tr-modal-option').forEach(opt => {
        opt.addEventListener('click', () => {
          modal.querySelectorAll('#tr-engine-options .tr-modal-option').forEach(o => o.classList.remove('selected'));
          opt.classList.add('selected');
          opt.querySelector('input').checked = true;
          this.settings.engine = opt.dataset.value;
          this.saveSettings();
          this.sendToContent('updateSettings', this.settings);
          this.showModalStatus('翻译平台已更新');
        });
      });

      modal.querySelector('#tr-target-lang').addEventListener('change', (e) => {
        this.settings.targetLang = e.target.value;
        this.saveSettings();
        this.sendToContent('updateSettings', this.settings);
        this.showModalStatus('译文语言已更新');
      });

      modal.querySelector('#tr-source-lang').addEventListener('change', (e) => {
        this.settings.sourceLang = e.target.value;
        this.saveSettings();
        this.sendToContent('updateSettings', this.settings);
        this.showModalStatus('原文语言已更新');
      });
    }

    showModalStatus(msg) {
      const status = document.getElementById('tr-modal-status');
      if (!status) return;
      status.textContent = msg;
      status.className = 'tr-modal-status success';
      clearTimeout(status._timer);
      status._timer = setTimeout(() => {
        status.textContent = '';
        status.className = 'tr-modal-status';
      }, 2000);
    }

    sendToContent(action, settings) {
      window.postMessage({ type: 'TR_UPDATE_SETTINGS', settings }, '*');
    }

    showToast(message) {
      const toast = document.createElement('div');
      toast.className = 'bilingual-toast bilingual-toast-show';
      toast.textContent = message;
      document.body.appendChild(toast);
      setTimeout(() => toast.remove(), 2500);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => new FloatingPanel());
  } else {
    new FloatingPanel();
  }
})();