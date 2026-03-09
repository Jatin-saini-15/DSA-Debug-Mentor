/**
 * Background service worker — handles extension lifecycle events,
 * message routing between content scripts and popup.
 */

// Track active LeetCode tabs
const activeTabs = new Map();

// Extension install/update handler
chrome.runtime.onInstalled.addListener((details) => {
  if (details.reason === 'install') {
    // Set default settings on first install
    chrome.storage.sync.set({
      mentorMode: 'balanced',
      autoDetectApproach: true,
      showApproachBadge: true,
      proactiveInterval: 3,
      solutionFailThreshold: 3
    });
  }
});

// Listen for messages from content scripts and popup
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  switch (message.type) {
    case 'openPopup':
      // Can't programmatically open popup in MV3;
      // Instead send a notification to the user
      break;

    case 'tabActive':
      if (sender.tab) {
        activeTabs.set(sender.tab.id, {
          slug: message.slug,
          title: message.title,
          timestamp: Date.now()
        });
      }
      break;

    case 'tabInactive':
      if (sender.tab) {
        activeTabs.delete(sender.tab.id);
      }
      break;

    case 'getActiveTabs':
      sendResponse({ tabs: Array.from(activeTabs.entries()) });
      return true;
  }
});

// Clean up when a tab is closed
chrome.tabs.onRemoved.addListener((tabId) => {
  activeTabs.delete(tabId);
});

// Handle tab URL changes (SPA navigation)
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.url && tab.url) {
    const isLeetCode = /leetcode\.com\/problems\//.test(tab.url);
    if (!isLeetCode && activeTabs.has(tabId)) {
      activeTabs.delete(tabId);
    }
  }
});
