/**
 * LeetCode DOM parser — extracts problem info, code, test cases, and results.
 * Uses multiple fallback selectors to handle LeetCode DOM changes.
 */
const LeetCodeParser = {
  /**
   * Selectors with fallbacks for resilience against DOM changes.
   */
  SELECTORS: {
    title: [
      '[data-cy="question-title"]',
      '.text-title-large a',
      '.css-v3d350',
      'div[class*="title"] a',
      'h4[class*="title"]'
    ],
    difficulty: [
      'div[class*="difficulty"]',
      'div[diff]',
      'span[class*="difficulty"]'
    ],
    description: [
      'div[class*="description"]',
      '.question-content',
      'div[class*="content"] div[class*="markdown"]',
      'div[data-track-load="description_content"]'
    ],
    // Monaco editor selectors
    codeEditor: [
      '.monaco-editor',
      'div[class*="CodeMirror"]',
      '.view-lines'
    ],
    codeLines: [
      '.view-lines .view-line',
      '.CodeMirror-lines .CodeMirror-line'
    ],
    runButton: [
      'button[data-e2e-locator="console-run-button"]',
      'button[class*="run-code"]',
      'button:has(svg):has(span)',
    ],
    submitButton: [
      'button[data-e2e-locator="console-submit-button"]',
      'button[class*="submit"]',
    ],
    resultContainer: [
      'div[data-e2e-locator="console-result"]',
      'div[class*="result"]',
      'div[id="result"]'
    ],
    languageSelector: [
      'button[id*="lang"]',
      'div[class*="lang-select"]',
      'button[class*="ant-select-selection-item"]'
    ],
    testCaseInput: [
      'div[data-e2e-locator="console-testcase-input"]',
      'textarea[class*="testcase"]',
      '.custom-testcase textarea'
    ]
  },

  /**
   * Query using fallback selectors. Returns first match.
   * @param {string[]} selectors
   * @returns {Element|null}
   */
  queryWithFallback(selectors) {
    for (const sel of selectors) {
      try {
        const el = document.querySelector(sel);
        if (el) return el;
      } catch {
        // Invalid selector, skip
      }
    }
    return null;
  },

  /**
   * Query all using fallback selectors. Returns first non-empty result.
   * @param {string[]} selectors
   * @returns {NodeList|Element[]}
   */
  queryAllWithFallback(selectors) {
    for (const sel of selectors) {
      try {
        const els = document.querySelectorAll(sel);
        if (els.length > 0) return els;
      } catch {
        // Invalid selector, skip
      }
    }
    return [];
  },

  /**
   * Extract problem slug from the URL
   * @returns {string|null}
   */
  getProblemSlug() {
    const match = window.location.pathname.match(/\/problems\/([^/]+)/);
    return match ? match[1] : null;
  },

  /**
   * Get the problem title
   * @returns {string}
   */
  getTitle() {
    const el = this.queryWithFallback(this.SELECTORS.title);
    return el ? el.textContent.trim() : this.getProblemSlug() || 'Unknown Problem';
  },

  /**
   * Get problem difficulty
   * @returns {string}
   */
  getDifficulty() {
    const el = this.queryWithFallback(this.SELECTORS.difficulty);
    if (!el) return 'Unknown';
    const text = el.textContent.trim().toLowerCase();
    if (text.includes('easy')) return 'Easy';
    if (text.includes('medium')) return 'Medium';
    if (text.includes('hard')) return 'Hard';
    return 'Unknown';
  },

  /**
   * Get problem description text
   * @returns {string}
   */
  getDescription() {
    const el = this.queryWithFallback(this.SELECTORS.description);
    return el ? el.textContent.trim() : '';
  },

  /**
   * Get the user's current code from the Monaco editor.
   * Uses Monaco's model API if available, falls back to DOM scraping.
   * @returns {string}
   */
  getCode() {
    // Try Monaco API first (most reliable)
    const monacoEl = this.queryWithFallback(this.SELECTORS.codeEditor);
    if (monacoEl) {
      // Access Monaco model through the editor instance
      const editorInstance = monacoEl.querySelector('.monaco-editor');
      const target = editorInstance || monacoEl;

      // Try to get code via Monaco's internal API
      if (typeof monaco !== 'undefined' && monaco.editor) {
        const editors = monaco.editor.getEditors();
        if (editors.length > 0) {
          return editors[0].getValue();
        }
      }
    }

    // Fallback: scrape view-lines from DOM
    const lines = this.queryAllWithFallback(this.SELECTORS.codeLines);
    if (lines.length > 0) {
      return Array.from(lines).map(line => {
        // Get text content, preserving indentation
        const spans = line.querySelectorAll('span');
        if (spans.length > 0) {
          return Array.from(spans).map(s => s.textContent).join('');
        }
        return line.textContent;
      }).join('\n');
    }

    return '';
  },

  /**
   * Get the currently selected programming language
   * @returns {string}
   */
  getLanguage() {
    const el = this.queryWithFallback(this.SELECTORS.languageSelector);
    if (el) {
      const text = el.textContent.trim().toLowerCase();
      if (text.includes('python')) return 'python';
      if (text.includes('java') && !text.includes('javascript')) return 'java';
      if (text.includes('javascript')) return 'javascript';
      if (text.includes('typescript')) return 'typescript';
      if (text.includes('c++') || text.includes('cpp')) return 'cpp';
      if (text.includes('c#')) return 'csharp';
      if (text.includes('go')) return 'go';
      if (text.includes('rust')) return 'rust';
      return text;
    }
    return 'unknown';
  },

  /**
   * Detect if the Run Code button exists and attach a click listener
   * @param {Function} callback
   * @returns {boolean}
   */
  onRunCode(callback) {
    return this._attachButtonListener(this.SELECTORS.runButton, callback, 'run');
  },

  /**
   * Detect if the Submit button exists and attach a click listener
   * @param {Function} callback
   * @returns {boolean}
   */
  onSubmit(callback) {
    return this._attachButtonListener(this.SELECTORS.submitButton, callback, 'submit');
  },

  /**
   * Attach click listener to a button found by selectors
   * @private
   */
  _attachButtonListener(selectors, callback, type) {
    // Look for buttons with matching text
    const allButtons = document.querySelectorAll('button');
    for (const btn of allButtons) {
      const text = btn.textContent.trim().toLowerCase();
      if (type === 'run' && (text === 'run' || text === 'run code')) {
        if (!btn.dataset.dsaMentorBound) {
          btn.dataset.dsaMentorBound = 'true';
          btn.addEventListener('click', () => callback('run'));
        }
        return true;
      }
      if (type === 'submit' && (text === 'submit' || text === 'submit code')) {
        if (!btn.dataset.dsaMentorBound) {
          btn.dataset.dsaMentorBound = 'true';
          btn.addEventListener('click', () => callback('submit'));
        }
        return true;
      }
    }

    // Fallback: use data-e2e-locator selectors
    const el = this.queryWithFallback(selectors);
    if (el && !el.dataset.dsaMentorBound) {
      el.dataset.dsaMentorBound = 'true';
      el.addEventListener('click', () => callback(type));
      return true;
    }
    return false;
  },

  /**
   * Check if we're on a LeetCode problem page
   * @returns {boolean}
   */
  isProblemPage() {
    return /leetcode\.com\/problems\/[^/]+/.test(window.location.href);
  },

  /**
   * Wait for the code editor to be ready with exponential backoff
   * @param {number} maxAttempts
   * @returns {Promise<boolean>}
   */
  async waitForEditor(maxAttempts = 10) {
    let attempt = 0;
    while (attempt < maxAttempts) {
      const editor = this.queryWithFallback(this.SELECTORS.codeEditor);
      if (editor) return true;
      const delay = Math.min(500 * Math.pow(2, attempt), 10000);
      await new Promise(r => setTimeout(r, delay));
      attempt++;
    }
    return false;
  },

  /**
   * Detect LeetCode theme (dark/light)
   * @returns {'dark'|'light'}
   */
  getTheme() {
    const body = document.body;
    if (body.classList.contains('dark') || body.getAttribute('data-theme') === 'dark') {
      return 'dark';
    }
    const bgColor = getComputedStyle(body).backgroundColor;
    if (bgColor) {
      const rgb = bgColor.match(/\d+/g);
      if (rgb && rgb.length >= 3) {
        const brightness = (parseInt(rgb[0]) * 299 + parseInt(rgb[1]) * 587 + parseInt(rgb[2]) * 114) / 1000;
        return brightness < 128 ? 'dark' : 'light';
      }
    }
    return 'dark'; // Default to dark since LeetCode defaults to dark
  },

  /**
   * Get result status after a run/submit
   * @returns {{ status: string, passed: boolean, details: string }}
   */
  getResult() {
    const container = this.queryWithFallback(this.SELECTORS.resultContainer);
    if (!container) return { status: 'pending', passed: false, details: '' };

    const text = container.textContent.trim().toLowerCase();
    if (text.includes('accepted')) {
      return { status: 'accepted', passed: true, details: container.textContent.trim() };
    }
    if (text.includes('wrong answer')) {
      return { status: 'wrong_answer', passed: false, details: container.textContent.trim() };
    }
    if (text.includes('time limit')) {
      return { status: 'tle', passed: false, details: container.textContent.trim() };
    }
    if (text.includes('runtime error')) {
      return { status: 'runtime_error', passed: false, details: container.textContent.trim() };
    }
    if (text.includes('compile error') || text.includes('compilation error')) {
      return { status: 'compile_error', passed: false, details: container.textContent.trim() };
    }
    if (text.includes('memory limit')) {
      return { status: 'mle', passed: false, details: container.textContent.trim() };
    }
    return { status: 'unknown', passed: false, details: container.textContent.trim() };
  }
};
