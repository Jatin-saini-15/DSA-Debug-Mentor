/**
 * Monitor — passive monitoring engine that watches user behavior
 * and triggers proactive mentor messages.
 * Handles idle detection, code change tracking, and behavioral analysis.
 */
const Monitor = {
  _pollInterval: null,
  _lastCode: '',
  _lastCodeChangeTime: Date.now(),
  _lastProactiveMessage: 0,
  _lastRunCode: '',
  _lastRunTime: 0,
  _runWithoutChangeCount: 0,
  _editingFunction: null,
  _editFunctionCount: 0,
  _isTyping: false,
  _typingTimeout: null,
  _settings: null,
  _onProactiveMessage: null,
  _initialized: false,

  /**
   * Minimum gap between proactive messages (ms)
   */
  MIN_MESSAGE_GAP: 90000, // 90 seconds

  /**
   * Initialize the monitor
   * @param {Function} onProactiveMessage - Callback when a proactive message should show
   * @param {Object} settings - User settings
   */
  async init(onProactiveMessage, settings) {
    this._onProactiveMessage = onProactiveMessage;
    this._settings = settings;
    this._lastCode = LeetCodeParser.getCode();
    this._lastCodeChangeTime = Date.now();

    // Initialize flag BEFORE starting polling to avoid early-exit in first tick
    this._initialized = true;

    this._startPolling();
    this._setupTypingDetection();
  },

  /**
   * Update settings (e.g., when user changes aggressiveness)
   */
  updateSettings(settings) {
    this._settings = settings;
  },

  /**
   * Start the polling loop
   * @private
   */
  _startPolling() {
    if (this._pollInterval) clearInterval(this._pollInterval);

    // Poll every 5 seconds
    this._pollInterval = setInterval(() => {
      this._poll();
    }, 5000);
  },

  /**
   * Core polling function — runs every 5 seconds
   * @private
   */
  _poll() {
    if (!this._initialized) return;

    const currentCode = LeetCodeParser.getCode();
    const now = Date.now();

    // Check if code changed
    if (currentCode !== this._lastCode) {
      this._lastCode = currentCode;
      this._lastCodeChangeTime = now;
      SessionTracker.recordCodeChange(currentCode);
    }

    // Get proactive interval from settings
    const proactiveMinutes = this._settings?.proactiveInterval || 3;
    const proactiveMs = proactiveMinutes * 60 * 1000;

    // Check idle time (code hasn't changed)
    const idleTime = now - this._lastCodeChangeTime;

    // Suppress messages during typing
    if (this._isTyping) return;

    // Enforce minimum gap
    if (now - this._lastProactiveMessage < this.MIN_MESSAGE_GAP) return;

    // Passive mode: only message on very long idle
    if (this._settings?.mentorMode === 'passive' && idleTime < proactiveMs * 2) return;

    // Check: idle for configured interval
    if (idleTime >= proactiveMs) {
      const minutes = Math.floor(idleTime / 60000);
      this._triggerMessage(
        this._getIdleMessage(minutes),
        'idle'
      );
      // Reset to avoid spamming
      this._lastCodeChangeTime = now;
    }

    // Check: 20+ minutes without successful run
    const session = SessionTracker.getSession();
    if (session) {
      const totalMinutes = SessionTracker.getElapsedMinutes();
      if (totalMinutes >= 20 && session.successfulSubmissions === 0 && session.runCount > 0) {
        if (!session._longSessionWarned) {
          this._triggerMessage(
            "You've been at this for a while now. That's great persistence! Sometimes stepping back and re-reading the problem reveals something new. Want me to analyse your approach?",
            'long_session'
          );
          session._longSessionWarned = true;
        }
      }

      // Check: solved very fast
      if (totalMinutes < 2 && session.outcome === 'solved' && !session._fastSolveAcked) {
        this._triggerMessage(
          "Wow, that was fast! 🔥 Can you explain your approach out loud? And think about whether there's an even more optimal way.",
          'fast_solve'
        );
        session._fastSolveAcked = true;
      }
    }
  },

  /**
   * Called when user clicks Run Code or Submit
   * @param {string} type - 'run' or 'submit'
   */
  onCodeRun(type) {
    const currentCode = LeetCodeParser.getCode();
    const now = Date.now();

    if (type === 'run') {
      SessionTracker.recordRun();

      // Check: same code run twice without changes
      if (currentCode === this._lastRunCode && this._lastRunCode.length > 0) {
        this._runWithoutChangeCount++;
        if (this._runWithoutChangeCount >= 2 && !this._isTyping) {
          this._triggerMessage(
            "Same code, same result — what hypothesis are you testing? If you're expecting different output, something needs to change. Want me to help trace through it?",
            'same_code_run'
          );
          this._runWithoutChangeCount = 0;
        }
      } else {
        this._runWithoutChangeCount = 0;
      }

      this._lastRunCode = currentCode;
      this._lastRunTime = now;
    }

    if (type === 'submit') {
      // Result checking happens async via MutationObserver in content.js
      this._lastRunCode = currentCode;
    }
  },

  /**
   * Called when a paste event is detected
   * @param {number} charDiff - Size of the paste
   */
  onPossiblePaste(charDiff) {
    if (charDiff > 100 && !this._isTyping) {
      this._triggerMessage(
        "I noticed a large code change. Did you write this yourself, or are you referencing something? No judgment — just want to give you the right kind of help.",
        'paste_detected'
      );
    }
  },

  /**
   * Setup typing detection to suppress proactive messages during active editing
   * @private
   */
  _setupTypingDetection() {
    // Listen for keyboard events on the page
    document.addEventListener('keydown', (e) => {
      // Only count keys in the editor area
      const target = e.target;
      if (target.closest('.monaco-editor') || target.closest('.CodeMirror')) {
        this._isTyping = true;
        if (this._typingTimeout) clearTimeout(this._typingTimeout);
        this._typingTimeout = setTimeout(() => {
          this._isTyping = false;
        }, 3000); // Stop considering as "typing" after 3s of no keystrokes
      }
    }, true);
  },

  /**
   * Get an appropriate idle message
   * @private
   */
  _getIdleMessage(minutes) {
    const messages = [
      `Looks like you've been thinking for ${minutes} minutes. That's okay — sometimes the best ideas come after a pause. Want a nudge on where to start?`,
      "I see you've paused. Are you thinking about the approach, or feeling stuck? I can help either way.",
      `${minutes} minutes of thinking time. If you're stuck on the approach, try breaking the problem into smaller pieces. Want me to help with that?`,
      "Still thinking? That's fine! Sometimes it helps to write out the approach in comments first, before coding it. Want a hint on the direction?"
    ];
    return messages[Math.floor(Math.random() * messages.length)];
  },

  /**
   * Trigger a proactive mentor message
   * @private
   */
  _triggerMessage(message, reason) {
    const now = Date.now();
    if (now - this._lastProactiveMessage < this.MIN_MESSAGE_GAP) return;
    if (this._isTyping) return;

    this._lastProactiveMessage = now;

    if (this._onProactiveMessage) {
      this._onProactiveMessage({
        message,
        reason,
        timestamp: now,
        type: 'proactive'
      });
    }
  },

  /**
   * Stop monitoring
   */
  stop() {
    if (this._pollInterval) {
      clearInterval(this._pollInterval);
      this._pollInterval = null;
    }
    if (this._typingTimeout) {
      clearTimeout(this._typingTimeout);
    }
    this._initialized = false;
  }
};
