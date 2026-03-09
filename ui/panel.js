/**
 * Panel UI Controller — manages the DSA Mentor side panel.
 * Handles rendering, user interactions, and communication with core modules.
 */
const PanelUI = {
  _panel: null,
  _chatArea: null,
  _isOpen: false,
  _initialized: false,

  /**
   * Initialize the panel by injecting HTML and CSS into the page
   */
  async init() {
    if (this._initialized) return;

    // Inject CSS
    const css = await this._loadAsset('ui/panel.css');
    if (css) {
      const style = document.createElement('style');
      style.id = 'dsa-mentor-styles';
      style.textContent = css;
      document.head.appendChild(style);
    }

    // Inject HTML
    const html = await this._loadAsset('ui/panel.html');
    if (html) {
      const parser = new DOMParser();
      const doc = parser.parseFromString(html, 'text/html');
      const panelEl = doc.getElementById('dsa-mentor-panel');
      if (panelEl) {
        document.body.appendChild(panelEl);
      }
    }

    this._panel = document.getElementById('dsa-mentor-panel');
    this._chatArea = document.getElementById('chatArea');

    if (!this._panel) {
      console.error('[DSA Mentor] Failed to initialize panel');
      return;
    }

    this._bindEvents();
    this._initialized = true;

    // Check if onboarding is needed
    const apiKey = await Storage.getApiKey();
    if (!apiKey) {
      this._showOnboarding();
    } else {
      // Start with panel collapsed only if no onboarding needed
      this._panel.classList.add('collapsed');
    }
  },

  /**
   * Load an asset file (CSS/HTML) via chrome.runtime
   * @private
   */
  async _loadAsset(path) {
    try {
      const url = chrome.runtime.getURL(path);
      const response = await fetch(url);
      return await response.text();
    } catch (err) {
      console.error(`[DSA Mentor] Failed to load ${path}:`, err);
      return null;
    }
  },

  /**
   * Bind all UI event handlers
   * @private
   */
  _bindEvents() {
    // Toggle panel
    const toggle = document.getElementById('panelToggle');
    if (toggle) {
      toggle.addEventListener('click', () => this.toggle());
    }

    // Minimize
    const minimizeBtn = document.getElementById('minimizeBtn');
    if (minimizeBtn) {
      minimizeBtn.addEventListener('click', () => this.collapse());
    }

    // Close
    const closeBtn = document.getElementById('closeBtn');
    if (closeBtn) {
      closeBtn.addEventListener('click', () => this.collapse());
    }

    // Analyse button
    const analyseBtn = document.getElementById('analyseBtn');
    if (analyseBtn) {
      analyseBtn.addEventListener('click', () => this._onAnalyse());
    }

    // Next Hint button
    const hintBtn = document.getElementById('hintBtn');
    if (hintBtn) {
      hintBtn.addEventListener('click', () => this._onNextHint());
    }

    // Approaches button
    const approachesBtn = document.getElementById('approachesBtn');
    if (approachesBtn) {
      approachesBtn.addEventListener('click', () => this._onShowApproaches());
    }

    // Settings button — show inline tip since MV3 can't open popup programmatically
    const settingsBtn = document.getElementById('settingsBtn');
    if (settingsBtn) {
      settingsBtn.addEventListener('click', () => {
        this.addMessage({
          message: "To change settings or add your API key, click the DSA Debug Mentor icon in your Chrome toolbar (puzzle piece icon → DSA Debug Mentor).",
          type: 'mentor',
          title: '⚙️ Settings'
        });
      });
    }

    // Solution buttons
    const solutionBtn = document.getElementById('solutionBtn');
    if (solutionBtn) {
      solutionBtn.addEventListener('click', () => this._onShowSolutionPrompt());
    }

    const solutionCancel = document.getElementById('solutionCancel');
    if (solutionCancel) {
      solutionCancel.addEventListener('click', () => {
        document.getElementById('solutionModal').style.display = 'none';
      });
    }

    const solutionConfirm = document.getElementById('solutionConfirm');
    if (solutionConfirm) {
      solutionConfirm.addEventListener('click', () => this._onConfirmSolution());
    }

    // Onboarding
    this._bindOnboarding();
  },

  /**
   * Bind onboarding flow events
   * @private
   */
  _bindOnboarding() {
    const saveKeyBtn = document.getElementById('onboardSaveKey');
    if (saveKeyBtn) {
      saveKeyBtn.addEventListener('click', async () => {
        const input = document.getElementById('onboardApiKey');
        const key = input ? input.value.trim() : '';
        if (!key) {
          input.style.borderColor = '#ef4444';
          return;
        }
        await Storage.setSync({ openaiApiKey: key });
        document.getElementById('onboardStep1').style.display = 'none';
        document.getElementById('onboardStep2').style.display = 'block';
      });
    }

    const next2Btn = document.getElementById('onboardNext2');
    if (next2Btn) {
      next2Btn.addEventListener('click', () => {
        document.getElementById('onboardStep2').style.display = 'none';
        document.getElementById('onboardStep3').style.display = 'block';
      });
    }

    const finishBtn = document.getElementById('onboardFinish');
    if (finishBtn) {
      finishBtn.addEventListener('click', () => {
        document.getElementById('onboardingOverlay').style.display = 'none';
        Storage.setLocal({ onboardingComplete: true });
      });
    }
  },

  /**
   * Show onboarding overlay
   * @private
   */
  _showOnboarding() {
    const overlay = document.getElementById('onboardingOverlay');
    if (overlay) {
      overlay.style.display = 'flex';
      this.expand(); // Open panel to show onboarding
    }
  },

  /**
   * Toggle panel open/closed
   */
  toggle() {
    if (this._panel.classList.contains('collapsed')) {
      this.expand();
    } else {
      this.collapse();
    }
  },

  /**
   * Expand the panel
   */
  expand() {
    this._panel.classList.remove('collapsed');
    this._isOpen = true;
    // Clear pulse notification
    const pulse = document.getElementById('togglePulse');
    if (pulse) pulse.classList.remove('active');
  },

  /**
   * Collapse the panel
   */
  collapse() {
    this._panel.classList.add('collapsed');
    this._isOpen = false;
  },

  /**
   * Show a notification pulse on the toggle when panel is collapsed
   */
  notifyPulse() {
    if (!this._isOpen) {
      const pulse = document.getElementById('togglePulse');
      if (pulse) pulse.classList.add('active');
    }
  },

  /**
   * Update problem info display
   * @param {{ title: string, approach: string, approachEmoji: string, complexity: string }}
   */
  updateProblemInfo({ title, approach, approachEmoji, complexity }) {
    const titleEl = document.getElementById('problemTitle');
    if (titleEl && title) {
      titleEl.textContent = `📌 ${title}`;
    }

    if (approach) {
      this.updateApproach(approach, approachEmoji, complexity);
    }
  },

  /**
   * Update approach badge
   */
  updateApproach(approach, emoji, complexity) {
    const badge = document.getElementById('approachText');
    if (badge) {
      badge.textContent = complexity ? `${approach} (${complexity})` : approach;
    }
    const iconEl = document.getElementById('approachBadge');
    if (iconEl) {
      const iconSpan = iconEl.querySelector('.stat-icon');
      if (iconSpan && emoji) iconSpan.textContent = emoji;
    }
  },

  /**
   * Update timer and run count displays
   */
  updateStats(stats) {
    const timeEl = document.getElementById('timeText');
    if (timeEl) timeEl.textContent = stats.time;

    const runsEl = document.getElementById('runsText');
    if (runsEl) runsEl.textContent = `${stats.runs} runs`;
  },

  /**
   * Add a chat bubble to the chat area
   * @param {{ message: string, type: string, title?: string, level?: number }}
   */
  addMessage({ message, type = 'mentor', title, level }) {
    // Remove welcome message on first real message
    const welcome = document.getElementById('welcomeMessage');
    if (welcome) welcome.remove();

    const bubble = document.createElement('div');
    bubble.className = `chat-bubble bubble-${type}`;

    let labelHtml = '';
    if (title) {
      labelHtml = `<div class="bubble-label">${title}</div>`;
    } else if (type === 'proactive') {
      labelHtml = '<div class="bubble-label">💬 Mentor</div>';
    } else if (type === 'hint') {
      const hintLevelBar = this._renderHintDots(level || 0);
      labelHtml = `<div class="bubble-label">💡 Hint Level ${level || ''}</div>${hintLevelBar}`;
    }

    const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    bubble.innerHTML = `
      <div class="bubble-content">
        ${labelHtml}
        <div class="bubble-message">${this._escapeHtml(message)}</div>
        <div class="bubble-time">${time}</div>
      </div>
    `;

    this._chatArea.appendChild(bubble);
    this._scrollToBottom();

    // If panel is collapsed, show notification pulse
    if (!this._isOpen) {
      this.notifyPulse();
    }
  },

  /**
   * Add a solution display to the chat
   * @param {{ explanation: string, code: string, walkthrough: string, takeaway: string }}
   */
  addSolution({ explanation, code, walkthrough, takeaway }) {
    const welcome = document.getElementById('welcomeMessage');
    if (welcome) welcome.remove();

    const div = document.createElement('div');
    div.className = 'chat-bubble bubble-mentor';
    div.innerHTML = `
      <div class="bubble-content">
        <div class="bubble-label">🔓 Solution</div>
        <div class="solution-display">
          <div class="solution-section">
            <h4>Explanation</h4>
            <p>${this._escapeHtml(explanation)}</p>
          </div>
          <div class="solution-section">
            <h4>Code</h4>
            <div class="solution-code">${this._escapeHtml(code)}</div>
          </div>
          <div class="solution-section">
            <h4>Walkthrough</h4>
            <p>${this._escapeHtml(walkthrough)}</p>
          </div>
          <div class="solution-takeaway">
            <h4>💡 Key Takeaway</h4>
            <p>${this._escapeHtml(takeaway)}</p>
          </div>
        </div>
      </div>
    `;

    this._chatArea.appendChild(div);
    this._scrollToBottom();
  },

  /**
   * Show loading indicator
   * @returns {HTMLElement} - The loading element (call .remove() when done)
   */
  showLoading() {
    const loading = document.createElement('div');
    loading.className = 'chat-bubble bubble-mentor';
    loading.innerHTML = `
      <div class="bubble-content">
        <div class="typing-indicator">
          <div class="loading-dots">
            <span></span><span></span><span></span>
          </div>
          Mentor is thinking...
        </div>
      </div>
    `;
    this._chatArea.appendChild(loading);
    this._scrollToBottom();
    return loading;
  },

  /**
   * Render hint level dots
   * @private
   */
  _renderHintDots(currentLevel) {
    let html = '<div class="hint-level-bar">';
    for (let i = 1; i <= 5; i++) {
      let cls = 'hint-dot';
      if (i < currentLevel) cls += ' filled';
      if (i === currentLevel) cls += ' current';
      html += `<div class="${cls}"></div>`;
    }
    html += '</div>';
    return html;
  },

  /**
   * Enable/disable hint button
   */
  setHintButtonEnabled(enabled) {
    const btn = document.getElementById('hintBtn');
    if (btn) btn.disabled = !enabled;
  },

  /**
   * Show/hide solution button
   */
  showSolutionButton(show) {
    const bar = document.getElementById('solutionBar');
    if (bar) bar.style.display = show ? 'block' : 'none';
  },

  /**
   * Handle Analyse button click
   * @private
   */
  async _onAnalyse() {
    const apiKey = await Storage.getApiKey();
    if (!apiKey) {
      this.addMessage({
        message: "⚠️ No API key configured. Click the settings gear ⚙️ or use the extension popup to add your OpenAI API key.",
        type: 'error'
      });
      return;
    }

    const code = LeetCodeParser.getCode();
    if (!code || code.trim().length < 10) {
      this.addMessage({
        message: "I don't see enough code to analyse yet. Write some code first, then I'll help!",
        type: 'mentor'
      });
      return;
    }

    const loading = this.showLoading();
    const description = LeetCodeParser.getDescription();
    const language = LeetCodeParser.getLanguage();
    const approach = ApproachDetector.detectHeuristic(code);

    const context = {
      code,
      problemDescription: description,
      approach: approach.approach,
      language
    };

    const hint = await HintEngine.startAnalysis(context, apiKey);
    loading.remove();

    if (hint.type === 'error') {
      this.addMessage({ message: hint.message, type: 'error' });
    } else {
      this.addMessage({
        message: hint.message,
        type: 'hint',
        title: `💡 Level ${hint.level} — ${hint.title}`,
        level: hint.level
      });
      this.setHintButtonEnabled(HintEngine.hasNextHint());
    }

    // Update approach detection
    if (approach.approach !== 'Unknown') {
      this.updateApproach(approach.approach, approach.emoji, approach.complexity);
      await SessionTracker.recordApproach(approach.approach);

      // Also trigger LLM approach detection in background
      this._detectApproachLLM(code, description, apiKey);
    }
  },

  /**
   * Background LLM approach detection
   * @private
   */
  async _detectApproachLLM(code, description, apiKey) {
    const result = await ApproachDetector.detectWithLLM(code, description, apiKey);
    if (result.fromLLM) {
      this.updateApproach(result.approach, result.emoji, result.complexity);

      if (result.canImprove && result.improvementHint) {
        // Don't show immediately — wait for a natural moment
        this._pendingImprovementHint = result.improvementHint;
      }
    }
  },

  /**
   * Handle Next Hint button click
   * @private
   */
  async _onNextHint() {
    const hint = await HintEngine.getNextHint();
    if (!hint) {
      this.setHintButtonEnabled(false);
      return;
    }

    this.addMessage({
      message: hint.message,
      type: 'hint',
      title: `💡 Level ${hint.level} — ${hint.title}`,
      level: hint.level
    });

    this.setHintButtonEnabled(HintEngine.hasNextHint());

    // Check if solution should be unlockable
    const session = SessionTracker.getSession();
    const settings = await Storage.getSettings();
    if (session && !HintEngine.hasNextHint()) {
      if (session.failedSubmissions >= settings.solutionFailThreshold) {
        this.showSolutionButton(true);
      }
    }
  },

  /**
   * Show approach comparison cards
   * @private
   */
  async _onShowApproaches() {
    const code = LeetCodeParser.getCode();
    const currentApproach = ApproachDetector.detectHeuristic(code);

    const approaches = [
      {
        name: '🐢 Brute Force',
        complexity: 'O(n²)',
        badge: 'brute',
        desc: 'Nested loops, check every pair. Simple but slow for large inputs.',
        isCurrent: currentApproach.approach === 'Brute Force'
      },
      {
        name: '⚡ Better',
        complexity: 'O(n log n)',
        badge: 'better',
        desc: 'Sort first, then use binary search or single pass. Good balance.',
        isCurrent: currentApproach.approach === 'Better'
      },
      {
        name: '🚀 Optimal',
        complexity: 'O(n)',
        badge: 'optimal',
        desc: 'Hash map, two pointers, or sliding window. Single pass, constant lookups.',
        isCurrent: currentApproach.approach === 'Optimal'
      }
    ];

    // Build approach cards HTML
    let cardsHtml = '<div class="approach-cards">';
    for (const a of approaches) {
      cardsHtml += `
        <div class="approach-card ${a.isCurrent ? 'current' : ''}">
          <div class="approach-card-header">
            <span class="approach-card-title">${a.name}</span>
            <span class="approach-card-badge ${a.badge}">${a.complexity}</span>
          </div>
          <div class="approach-card-desc">${a.desc}${a.isCurrent ? ' <strong>(Your current approach)</strong>' : ''}</div>
        </div>
      `;
    }
    cardsHtml += '</div>';

    // Add as a message
    const welcome = document.getElementById('welcomeMessage');
    if (welcome) welcome.remove();

    const bubble = document.createElement('div');
    bubble.className = 'chat-bubble bubble-mentor';
    bubble.innerHTML = `
      <div class="bubble-content">
        <div class="bubble-label">📊 Approach Comparison</div>
        ${cardsHtml}
      </div>
    `;
    this._chatArea.appendChild(bubble);
    this._scrollToBottom();
  },

  /**
   * Show solution confirmation modal
   * @private
   */
  _onShowSolutionPrompt() {
    const modal = document.getElementById('solutionModal');
    if (modal) modal.style.display = 'flex';
  },

  /**
   * Handle solution confirmation
   * @private
   */
  async _onConfirmSolution() {
    const modal = document.getElementById('solutionModal');
    if (modal) modal.style.display = 'none';

    const apiKey = await Storage.getApiKey();
    if (!apiKey) {
      this.addMessage({ message: '⚠️ API key required.', type: 'error' });
      return;
    }

    const loading = this.showLoading();
    const code = LeetCodeParser.getCode();
    const description = LeetCodeParser.getDescription();
    const language = LeetCodeParser.getLanguage();

    const solution = await HintEngine.generateSolution(
      { code, problemDescription: description, language },
      apiKey
    );

    loading.remove();

    if (solution.type === 'error') {
      this.addMessage({ message: solution.message, type: 'error' });
    } else {
      this.addSolution(solution);
    }
  },

  /**
   * Scroll chat area to bottom
   * @private
   */
  _scrollToBottom() {
    if (this._chatArea) {
      this._chatArea.scrollTop = this._chatArea.scrollHeight;
    }
  },

  /**
   * Escape HTML to prevent XSS
   * @private
   */
  _escapeHtml(text) {
    if (!text) return '';
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  },

  /**
   * Update stats display from session tracker (called on interval)
   */
  refreshStats() {
    const stats = SessionTracker.getStats();
    this.updateStats(stats);
  }
};
