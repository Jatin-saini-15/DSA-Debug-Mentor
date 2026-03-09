/**
 * Session Tracker — tracks per-problem session data:
 * time, runs, submissions, hints, approach, outcome.
 * Persists to chrome.storage.local keyed by problem slug.
 */
const SessionTracker = {
  _current: null,
  _timerInterval: null,

  /**
   * Start or resume a session for a problem
   * @param {string} slug - Problem slug from URL
   * @param {string} title - Problem title
   */
  async startSession(slug, title) {
    const storageKey = `session_${slug}`;
    const existing = await Storage.getLocal([storageKey]);

    if (existing[storageKey]) {
      this._current = existing[storageKey];
      // Resume timer from where we left off
    } else {
      this._current = {
        slug,
        title,
        startTime: Date.now(),
        totalTimeMs: 0,
        runCount: 0,
        submitCount: 0,
        failedSubmissions: 0,
        successfulSubmissions: 0,
        hintLevel: 0,
        solutionRevealed: false,
        approach: null,
        outcome: 'in_progress', // in_progress | solved | gave_up
        lastCode: '',
        lastCodeChangeTime: Date.now(),
        codeSnapshots: [],
        pastedCode: false,
        history: [] // Array of { event, timestamp, details }
      };
    }

    this._startTimer();
    this._addEvent('session_started');
    await this._save();
  },

  /**
   * Start the elapsed time timer
   * @private
   */
  _startTimer() {
    if (this._timerInterval) clearInterval(this._timerInterval);
    const sessionStart = Date.now();
    const baseTime = this._current.totalTimeMs || 0;

    this._timerInterval = setInterval(() => {
      if (this._current) {
        this._current.totalTimeMs = baseTime + (Date.now() - sessionStart);
        this._save();
      }
    }, 30000); // Save every 30s
  },

  /**
   * Get elapsed time in minutes
   * @returns {number}
   */
  getElapsedMinutes() {
    if (!this._current) return 0;
    const baseTime = this._current.totalTimeMs || 0;
    return Math.floor(baseTime / 60000);
  },

  /**
   * Get elapsed time formatted
   * @returns {string}
   */
  getElapsedFormatted() {
    const mins = this.getElapsedMinutes();
    if (mins < 1) return '< 1 min';
    if (mins < 60) return `${mins} min`;
    const hrs = Math.floor(mins / 60);
    const remainMins = mins % 60;
    return `${hrs}h ${remainMins}m`;
  },

  /**
   * Record a code run attempt
   */
  async recordRun() {
    if (!this._current) return;
    this._current.runCount++;
    this._addEvent('run', { total: this._current.runCount });
    await this._save();
  },

  /**
   * Record a code submission
   * @param {boolean} passed
   * @param {string} details
   */
  async recordSubmission(passed, details) {
    if (!this._current) return;
    this._current.submitCount++;
    if (passed) {
      this._current.successfulSubmissions++;
      this._current.outcome = 'solved';
    } else {
      this._current.failedSubmissions++;
    }
    this._addEvent('submission', { passed, details, total: this._current.submitCount });
    await this._save();
  },

  /**
   * Record hint level advancement
   * @param {number} level
   */
  async recordHint(level) {
    if (!this._current) return;
    this._current.hintLevel = Math.max(this._current.hintLevel, level);
    this._addEvent('hint', { level });
    await this._save();
  },

  /**
   * Record approach detected
   * @param {string} approach
   */
  async recordApproach(approach) {
    if (!this._current) return;
    this._current.approach = approach;
    this._addEvent('approach_detected', { approach });
    await this._save();
  },

  /**
   * Record that solution was revealed
   */
  async recordSolutionRevealed() {
    if (!this._current) return;
    this._current.solutionRevealed = true;
    this._addEvent('solution_revealed');
    await this._save();
  },

  /**
   * Record code change
   * @param {string} code
   */
  async recordCodeChange(code) {
    if (!this._current) return;

    // Detect paste (large sudden change)
    const prevCode = this._current.lastCode || '';
    const charDiff = Math.abs(code.length - prevCode.length);
    if (charDiff > 100 && prevCode.length > 0) {
      this._current.pastedCode = true;
      this._addEvent('possible_paste', { charDiff });
    }

    this._current.lastCode = code;
    this._current.lastCodeChangeTime = Date.now();
    await this._save();
  },

  /**
   * Check if solution can be revealed
   * @param {number} threshold - Required failed submissions
   * @returns {boolean}
   */
  canRevealSolution(threshold = 3) {
    if (!this._current) return false;
    return this._current.failedSubmissions >= threshold && this._current.hintLevel >= 5;
  },

  /**
   * Get current session data
   * @returns {Object|null}
   */
  getSession() {
    return this._current;
  },

  /**
   * Get stats summary for display
   * @returns {Object}
   */
  getStats() {
    if (!this._current) {
      return { time: '0 min', runs: 0, submissions: 0, hints: 0, approach: 'None' };
    }
    return {
      time: this.getElapsedFormatted(),
      runs: this._current.runCount,
      submissions: this._current.submitCount,
      failedSubmissions: this._current.failedSubmissions,
      hints: this._current.hintLevel,
      approach: this._current.approach || 'Not detected',
      outcome: this._current.outcome,
      solutionRevealed: this._current.solutionRevealed
    };
  },

  /**
   * Add event to history
   * @private
   */
  _addEvent(event, details = {}) {
    if (!this._current) return;
    this._current.history.push({
      event,
      timestamp: Date.now(),
      details
    });
    // Keep last 200 events max
    if (this._current.history.length > 200) {
      this._current.history = this._current.history.slice(-200);
    }
  },

  /**
   * Save current session to storage
   * @private
   */
  async _save() {
    if (!this._current) return;
    try {
      const key = `session_${this._current.slug}`;
      await Storage.setLocal({ [key]: this._current });
    } catch (err) {
      console.error('[DSA Mentor] Failed to save session:', err);
    }
  },

  /**
   * End the current session
   */
  endSession() {
    if (this._timerInterval) {
      clearInterval(this._timerInterval);
      this._timerInterval = null;
    }
    this._save();
    this._current = null;
  },

  /**
   * Get all stored sessions for stats dashboard
   * @returns {Promise<Object[]>}
   */
  async getAllSessions() {
    return new Promise((resolve) => {
      chrome.storage.local.get(null, (items) => {
        const sessions = [];
        for (const [key, value] of Object.entries(items)) {
          if (key.startsWith('session_') && value.slug) {
            sessions.push(value);
          }
        }
        resolve(sessions);
      });
    });
  }
};
