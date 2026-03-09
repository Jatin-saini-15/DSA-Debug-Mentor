/**
 * Popup controller — manages the extension popup settings page.
 */
(function () {
  'use strict';

  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => document.querySelectorAll(sel);

  // ========== Init ==========
  document.addEventListener('DOMContentLoaded', async () => {
    await loadSettings();
    await loadStats();
    checkStatus();
    bindEvents();
  });

  // ========== Load Settings ==========
  async function loadSettings() {
    const result = await chrome.storage.sync.get([
      'openaiApiKey',
      'mentorMode',
      'proactiveInterval',
      'solutionFailThreshold',
      'autoDetectApproach',
      'showApproachBadge'
    ]);

    if (result.openaiApiKey) {
      $('#apiKeyInput').value = result.openaiApiKey;
    }
    if (result.mentorMode) {
      $('#mentorMode').value = result.mentorMode;
    }
    if (result.proactiveInterval) {
      $('#proactiveInterval').value = String(result.proactiveInterval);
    }
    if (result.solutionFailThreshold) {
      $('#solutionThreshold').value = String(result.solutionFailThreshold);
    }
    if (result.autoDetectApproach !== undefined) {
      $('#autoDetectApproach').checked = result.autoDetectApproach;
    }
    if (result.showApproachBadge !== undefined) {
      $('#showApproachBadge').checked = result.showApproachBadge;
    }
  }

  // ========== Load Stats ==========
  async function loadStats() {
    const items = await chrome.storage.local.get(null);
    let problems = 0;
    let solved = 0;
    let totalHints = 0;
    let revealed = 0;

    for (const [key, value] of Object.entries(items)) {
      if (key.startsWith('session_') && value && value.slug) {
        problems++;
        if (value.outcome === 'solved') solved++;
        totalHints += value.hintLevel || 0;
        if (value.solutionRevealed) revealed++;
      }
    }

    $('#statProblems').textContent = problems;
    $('#statSolved').textContent = solved;
    $('#statHints').textContent = totalHints;
    $('#statRevealed').textContent = revealed;
  }

  // ========== Check Extension Status ==========
  function checkStatus() {
    const dot = $('#statusDot');
    const text = $('#statusText');

    chrome.storage.sync.get(['openaiApiKey'], (result) => {
      if (result.openaiApiKey) {
        dot.className = 'status-dot active';
        text.textContent = 'Active — API key configured';
      } else {
        dot.className = 'status-dot error';
        text.textContent = 'No API key — set one below';
      }
    });
  }

  // ========== Bind Events ==========
  function bindEvents() {
    // Save API key
    $('#saveApiKey').addEventListener('click', async () => {
      const key = $('#apiKeyInput').value.trim();
      if (!key) {
        showToast('Please enter an API key', 'error');
        return;
      }

      await chrome.storage.sync.set({ openaiApiKey: key });
      const btn = $('#saveApiKey');
      btn.textContent = '✓ Saved!';
      btn.classList.add('saved');
      setTimeout(() => {
        btn.textContent = 'Save API Key';
        btn.classList.remove('saved');
      }, 2000);
      checkStatus();
      showToast('API key saved successfully', 'success');
    });

    // Toggle key visibility
    $('#toggleKeyVis').addEventListener('click', () => {
      const input = $('#apiKeyInput');
      input.type = input.type === 'password' ? 'text' : 'password';
    });

    // Auto-save all settings on change
    const settingInputs = [
      { id: 'mentorMode', key: 'mentorMode', type: 'value' },
      { id: 'proactiveInterval', key: 'proactiveInterval', type: 'number' },
      { id: 'solutionThreshold', key: 'solutionFailThreshold', type: 'number' },
      { id: 'autoDetectApproach', key: 'autoDetectApproach', type: 'checked' },
      { id: 'showApproachBadge', key: 'showApproachBadge', type: 'checked' }
    ];

    for (const setting of settingInputs) {
      const el = $(`#${setting.id}`);
      if (!el) continue;

      el.addEventListener('change', async () => {
        let value;
        if (setting.type === 'checked') {
          value = el.checked;
        } else if (setting.type === 'number') {
          const parsed = parseInt(el.value, 10);
          if (isNaN(parsed) || parsed < 1) {
            showToast('Please enter a valid number', 'error');
            return;
          }
          value = parsed;
        } else {
          value = el.value;
        }

        await chrome.storage.sync.set({ [setting.key]: value });

        // Notify content script of settings change
        chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
          if (tabs[0]) {
            chrome.tabs.sendMessage(tabs[0].id, {
              type: 'settingsChanged',
              settings: { [setting.key]: value }
            });
          }
        });

        showToast('Setting saved', 'success');
      });
    }
  }

  // ========== Toast ==========
  function showToast(message, type = 'success') {
    let toast = document.querySelector('.toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.className = 'toast';
      document.body.appendChild(toast);
    }
    toast.textContent = message;
    toast.className = `toast ${type}`;

    requestAnimationFrame(() => {
      toast.classList.add('show');
    });

    setTimeout(() => {
      toast.classList.remove('show');
    }, 2000);
  }
})();
