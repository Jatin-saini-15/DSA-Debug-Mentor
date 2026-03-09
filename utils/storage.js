/**
 * Storage utility — wraps chrome.storage with async/await helpers.
 */
const Storage = {
  /**
   * Get values from chrome.storage.local
   * @param {string|string[]} keys
   * @returns {Promise<Object>}
   */
  async getLocal(keys) {
    return new Promise((resolve) => {
      chrome.storage.local.get(keys, (result) => resolve(result));
    });
  },

  /**
   * Set values in chrome.storage.local
   * @param {Object} data
   * @returns {Promise<void>}
   */
  async setLocal(data) {
    return new Promise((resolve) => {
      chrome.storage.local.set(data, () => resolve());
    });
  },

  /**
   * Remove keys from chrome.storage.local
   * @param {string|string[]} keys
   * @returns {Promise<void>}
   */
  async removeLocal(keys) {
    return new Promise((resolve) => {
      chrome.storage.local.remove(keys, () => resolve());
    });
  },

  /**
   * Get values from chrome.storage.sync (settings)
   * @param {string|string[]} keys
   * @returns {Promise<Object>}
   */
  async getSync(keys) {
    return new Promise((resolve) => {
      chrome.storage.sync.get(keys, (result) => resolve(result));
    });
  },

  /**
   * Set values in chrome.storage.sync (settings)
   * @param {Object} data
   * @returns {Promise<void>}
   */
  async setSync(data) {
    return new Promise((resolve) => {
      chrome.storage.sync.set(data, () => resolve());
    });
  },

  /**
   * Get the API key from sync storage
   * @returns {Promise<string|null>}
   */
  async getApiKey() {
    const result = await this.getSync(['openaiApiKey']);
    return result.openaiApiKey || null;
  },

  /**
   * Get user settings with defaults
   * @returns {Promise<Object>}
   */
  async getSettings() {
    const defaults = {
      mentorMode: 'balanced',       // passive | balanced | active
      autoDetectApproach: true,
      showApproachBadge: true,
      proactiveInterval: 3,         // minutes
      solutionFailThreshold: 3,     // failed submissions before unlock
      theme: 'auto'                 // auto | dark | light
    };
    try {
      const result = await this.getSync(Object.keys(defaults));
      return { ...defaults, ...result };
    } catch (err) {
      console.warn('[DSA Mentor] Failed to load settings, using defaults:', err);
      return defaults;
    }
  },

  /**
   * Save user settings
   * @param {Object} settings
   * @returns {Promise<void>}
   */
  async saveSettings(settings) {
    return this.setSync(settings);
  }
};
