/**
 * Content Script — Main orchestrator for DSA Debug Mentor.
 * Runs on LeetCode problem pages. Coordinates all modules:
 * - LeetCodeParser (DOM scraping)
 * - SessionTracker (per-problem state)
 * - Monitor (idle/behavior detection)
 * - ApproachDetector (code classification)
 * - HintEngine (Socratic hints)
 * - PanelUI (side panel rendering)
 *
 * Handles SPA navigation, MutationObserver setup, and button binding.
 */
(function () {
  'use strict';

  // Guard against double-initialization
  if (window.__dsaMentorInitialized) return;
  window.__dsaMentorInitialized = true;

  let currentSlug = null;
  let codeDebouncer = null;
  let statsInterval = null;
  let buttonBindInterval = null;
  let urlCheckInterval = null;
  let approachDebouncer = null;
  let observer = null;

  /**
   * Main entry point — waits for LeetCode to load, then bootstraps
   */
  async function bootstrap() {
    if (!LeetCodeParser.isProblemPage()) return;

    // Wait for editor to be ready
    const editorReady = await LeetCodeParser.waitForEditor(10);
    if (!editorReady) {
      console.warn('[DSA Mentor] Editor not found after retries');
      return;
    }

    const slug = LeetCodeParser.getProblemSlug();
    if (!slug || slug === currentSlug) return;
    currentSlug = slug;

    console.log(`[DSA Mentor] Initializing for problem: ${slug}`);

    // Load settings
    const settings = await Storage.getSettings();

    // Initialize modules
    await initModules(slug, settings);

    // Setup monitoring
    setupMonitoring(settings);

    // Notify background
    chrome.runtime.sendMessage({
      type: 'tabActive',
      slug,
      title: LeetCodeParser.getTitle()
    });
  }

  /**
   * Initialize all modules for a problem
   */
  async function initModules(slug, settings) {
    // Reset hint engine
    HintEngine.reset();

    // Start session tracking
    const title = LeetCodeParser.getTitle();
    await SessionTracker.startSession(slug, title);

    // Initialize panel UI
    await PanelUI.init();
    PanelUI.updateProblemInfo({
      title,
      approach: null,
      approachEmoji: null,
      complexity: null
    });

    // Initialize monitor with proactive message callback
    await Monitor.init((msg) => {
      PanelUI.addMessage({
        message: msg.message,
        type: 'proactive'
      });
    }, settings);

    // Do initial approach detection if auto-detect is on
    if (settings.autoDetectApproach) {
      const code = LeetCodeParser.getCode();
      if (code && code.trim().length > 20) {
        const result = ApproachDetector.detectHeuristic(code);
        if (result.approach !== 'Unknown' && settings.showApproachBadge) {
          PanelUI.updateApproach(result.approach, result.emoji, result.complexity);
        }
      }
    }
  }

  /**
   * Setup all monitoring: code changes, button clicks, URL changes
   */
  function setupMonitoring(settings) {
    // Cleanup any previous monitoring
    cleanupMonitoring();

    // Code change debouncer (8 second debounce)
    codeDebouncer = createDebouncer((code) => {
      onCodeChanged(code, settings);
    }, 8000);

    // Approach detection debouncer (separate, longer debounce)
    approachDebouncer = createDebouncer(async (code) => {
      if (!settings.autoDetectApproach) return;
      const result = ApproachDetector.detectHeuristic(code);
      if (result.approach !== 'Unknown' && settings.showApproachBadge) {
        PanelUI.updateApproach(result.approach, result.emoji, result.complexity);
        await SessionTracker.recordApproach(result.approach);
      }
    }, 5000);

    // Setup MutationObserver on the editor
    setupEditorObserver();

    // Bind Run/Submit buttons (with retry since they load dynamically)
    bindActionButtons();
    buttonBindInterval = setInterval(() => bindActionButtons(), 3000);

    // Stats refresh interval
    statsInterval = setInterval(() => {
      PanelUI.refreshStats();
    }, 10000);

    // URL polling for SPA navigation (LeetCode is a React SPA, pushState won't fire popstate)
    let lastUrl = window.location.href;
    urlCheckInterval = setInterval(() => {
      const currentUrl = window.location.href;
      if (currentUrl !== lastUrl) {
        lastUrl = currentUrl;
        onUrlChange();
      }
    }, 1500);
  }

  /**
   * Setup MutationObserver on the Monaco editor to detect code changes
   */
  function setupEditorObserver() {
    const editorEl = document.querySelector('.monaco-editor');
    if (!editorEl) return;

    // Observe the view-lines container for code changes
    const viewLines = editorEl.querySelector('.view-lines');
    const target = viewLines || editorEl;

    if (observer) observer.disconnect();

    observer = new MutationObserver(() => {
      const code = LeetCodeParser.getCode();
      if (code) {
        codeDebouncer.invoke(code);
        approachDebouncer.invoke(code);
      }
    });

    observer.observe(target, {
      childList: true,
      subtree: true,
      characterData: true
    });
  }

  /**
   * Bind click handlers to Run Code and Submit buttons
   */
  function bindActionButtons() {
    LeetCodeParser.onRunCode((type) => {
      Monitor.onCodeRun(type);
      if (type === 'run') {
        SessionTracker.recordRun();
      }
      // Wait for result after a delay
      setTimeout(() => checkResult(type), 3000);
    });

    LeetCodeParser.onSubmit((type) => {
      Monitor.onCodeRun(type);
      // Check result with longer delay for submit
      setTimeout(() => checkResult(type), 5000);
    });
  }

  /**
   * Check execution result after Run/Submit
   */
  async function checkResult(type) {
    // Poll for result up to 15 seconds
    let attempts = 0;
    const check = setInterval(() => {
      const result = LeetCodeParser.getResult();
      attempts++;

      if (result.status !== 'pending' && result.status !== 'unknown') {
        clearInterval(check);
        onResultReceived(type, result);
      }

      if (attempts > 15) {
        clearInterval(check);
      }
    }, 1000);
  }

  /**
   * Handle execution result
   */
  async function onResultReceived(type, result) {
    if (type === 'submit') {
      await SessionTracker.recordSubmission(result.passed, result.details);

      if (result.passed) {
        const elapsed = SessionTracker.getElapsedMinutes();
        if (elapsed < 2) {
          PanelUI.addMessage({
            message: "Wow, that was fast! 🔥 Great job. Can you think of an alternative approach? Try to explain your solution out loud.",
            type: 'proactive'
          });
        } else {
          PanelUI.addMessage({
            message: `Nice work! 🎉 You solved it in ${SessionTracker.getElapsedFormatted()}. Click "Approaches" to see if there's a more optimal way.`,
            type: 'proactive'
          });
        }
      } else {
        const session = SessionTracker.getSession();
        const settings = await Storage.getSettings();

        if (session && session.failedSubmissions >= 2) {
          PanelUI.addMessage({
            message: `That's ${session.failedSubmissions} attempts. No worries — each failure is data. Click "Analyse" and I'll help you trace through the issue.`,
            type: 'proactive'
          });
        }

        // Show solution button if threshold met and all hints seen
        if (session &&
            session.failedSubmissions >= settings.solutionFailThreshold &&
            session.hintLevel >= 5) {
          PanelUI.showSolutionButton(true);
        }
      }
    }

    PanelUI.refreshStats();
  }

  /**
   * Handle code changes (after 8s debounce)
   */
  async function onCodeChanged(code, settings) {
    // Check for possible paste
    const session = SessionTracker.getSession();
    if (session) {
      const prevLen = (session.lastCode || '').length;
      const diff = Math.abs(code.length - prevLen);
      if (diff > 100 && prevLen > 0) {
        Monitor.onPossiblePaste(diff);
      }
    }

    await SessionTracker.recordCodeChange(code);
  }

  /**
   * Handle URL change (SPA navigation)
   */
  function onUrlChange() {
    if (LeetCodeParser.isProblemPage()) {
      const newSlug = LeetCodeParser.getProblemSlug();
      if (newSlug && newSlug !== currentSlug) {
        // Clean up current session
        cleanupMonitoring();
        Monitor.stop();
        SessionTracker.endSession();

        // Re-bootstrap for new problem
        currentSlug = null;
        setTimeout(bootstrap, 1000);
      }
    } else {
      // Left LeetCode problems page
      cleanupMonitoring();
      Monitor.stop();
      SessionTracker.endSession();
      currentSlug = null;

      chrome.runtime.sendMessage({ type: 'tabInactive' });
    }
  }

  /**
   * Cleanup monitoring intervals and observers
   */
  function cleanupMonitoring() {
    if (codeDebouncer) codeDebouncer.cancel();
    if (approachDebouncer) approachDebouncer.cancel();
    if (observer) observer.disconnect();
    if (statsInterval) clearInterval(statsInterval);
    if (buttonBindInterval) clearInterval(buttonBindInterval);
    if (urlCheckInterval) clearInterval(urlCheckInterval);
  }

  /**
   * Listen for messages from popup (settings changes)
   */
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.type === 'settingsChanged') {
      // Reload settings and update monitor
      Storage.getSettings().then((settings) => {
        Monitor.updateSettings(settings);
      });
    }
  });

  // ========== Startup ==========

  // Wait for page to be ready, then bootstrap
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      setTimeout(bootstrap, 1500);
    });
  } else {
    setTimeout(bootstrap, 1500);
  }
})();
