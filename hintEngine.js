/**
 * Hint Engine — 5-level Socratic hint system.
 * Progressive hints that guide without giving the answer.
 * Uses LLM to generate contextual, problem-specific hints.
 */
const HintEngine = {
  _currentLevel: 0,
  _hints: [],
  _problemContext: null,
  _generating: false,

  /**
   * Reset hints for a new problem/analysis session
   */
  reset() {
    this._currentLevel = 0;
    this._hints = [];
    this._problemContext = null;
    this._generating = false;
  },

  /**
   * Get current hint level (0 = no hints used)
   * @returns {number}
   */
  getCurrentLevel() {
    return this._currentLevel;
  },

  /**
   * Check if there are more hints available
   * @returns {boolean}
   */
  hasNextHint() {
    return this._currentLevel < 5;
  },

  /**
   * Get all hints shown so far
   * @returns {Array}
   */
  getShownHints() {
    return this._hints.slice(0, this._currentLevel);
  },

  /**
   * Generate all 5 hint levels for the current problem context.
   * Called when user clicks "Analyse".
   * @param {Object} context - { code, problemDescription, approach, language, failingInput }
   * @param {string} apiKey
   * @returns {Promise<Object>} First hint
   */
  async startAnalysis(context, apiKey) {
    this._problemContext = context;
    this._currentLevel = 0;
    this._hints = [];

    if (!apiKey) {
      return {
        level: 1,
        message: '⚠️ API key not configured. Go to extension settings to add your OpenAI API key.',
        type: 'error'
      };
    }

    this._generating = true;

    try {
      const hints = await this._generateAllHints(context, apiKey);
      this._hints = hints;
      this._generating = false;

      // Advance to level 1 and return it
      this._currentLevel = 1;
      await SessionTracker.recordHint(1);
      return this._hints[0];
    } catch (err) {
      this._generating = false;
      console.error('[DSA Mentor] Hint generation failed:', err);
      return {
        level: 1,
        message: '😅 Had trouble analyzing your code. Try again in a moment.',
        type: 'error'
      };
    }
  },

  /**
   * Get the next hint level
   * @returns {Object|null}
   */
  async getNextHint() {
    if (this._currentLevel >= 5) return null;
    if (this._currentLevel >= this._hints.length) return null;

    this._currentLevel++;
    await SessionTracker.recordHint(this._currentLevel);
    return this._hints[this._currentLevel - 1];
  },

  /**
   * Generate all 5 levels of hints via LLM
   * @private
   */
  async _generateAllHints(context, apiKey) {
    const { code, problemDescription, approach, language } = context;

    const prompt = `You are a Socratic programming mentor. A student is solving a LeetCode problem and needs progressive guidance. DO NOT give the solution directly. Guide them to discover it.

Problem Description:
${problemDescription.substring(0, 800)}

Student's Current Code (${language}):
${code.substring(0, 2000)}

Detected Approach: ${approach || 'Unknown'}

Generate exactly 5 progressive hint levels. Each hint should be conversational and encouraging, like a senior engineer mentoring them. Use "you" to address the student directly.

Respond in EXACTLY this JSON format:
{
  "hints": [
    {
      "level": 1,
      "title": "Conceptual Check",
      "message": "Ask them what type of problem this is and what patterns they recognize. Be curious, not judgmental."
    },
    {
      "level": 2,
      "title": "Approach Validation",
      "message": "Comment on their current approach. Is it valid? Could it be better? Guide without revealing."
    },
    {
      "level": 3,
      "title": "Trace the Logic",
      "message": "Ask them to trace through a specific input. Point to where their logic might diverge from expected output."
    },
    {
      "level": 4,
      "title": "Pinpoint the Issue",
      "message": "Point to a specific line or section. Ask what a variable equals at a certain point. Help them see the bug."
    },
    {
      "level": 5,
      "title": "Near Solution",
      "message": "Give a strong directional hint about the fix, without writing the code. Describe what needs to change conceptually."
    }
  ]
}

Make each hint specific to THIS problem and THIS code. Reference actual variable names, line logic, and edge cases from their code. Be warm and encouraging.`;

    try {
      const response = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`
        },
        body: JSON.stringify({
          model: 'gpt-4o',
          messages: [{ role: 'user', content: prompt }],
          temperature: 0.7,
          max_tokens: 1200
        })
      });

      if (!response.ok) {
        throw new Error(`API error: ${response.status}`);
      }

      const data = await response.json();
      const content = data.choices[0].message.content.trim();

      const jsonMatch = content.match(/\{[\s\S]*\}/);
      if (!jsonMatch) throw new Error('Invalid response format');

      const parsed = JSON.parse(jsonMatch[0]);

      return parsed.hints.map(h => ({
        level: h.level,
        title: h.title,
        message: h.message,
        type: 'hint'
      }));
    } catch (err) {
      // Return generic Socratic hints as fallback
      return this._getFallbackHints(approach);
    }
  },

  /**
   * Fallback hints when LLM is unavailable
   * @private
   */
  _getFallbackHints(approach) {
    return [
      {
        level: 1,
        title: 'Conceptual Check',
        message: "Let's start with the basics — what type of problem pattern do you think this is? Think about what data structures might be useful here.",
        type: 'hint'
      },
      {
        level: 2,
        title: 'Approach Validation',
        message: `Your current approach looks like ${approach || 'it could be refined'}. Is this the most efficient way? What's the time complexity of your current solution?`,
        type: 'hint'
      },
      {
        level: 3,
        title: 'Trace the Logic',
        message: "Try tracing through your code with a small example input. At each step, write down what your variables hold. Where does the actual output diverge from what you expect?",
        type: 'hint'
      },
      {
        level: 4,
        title: 'Pinpoint the Issue',
        message: "Look at your loop conditions and edge cases carefully. What happens with an empty input? What about duplicate values? Check your index boundaries.",
        type: 'hint'
      },
      {
        level: 5,
        title: 'Near Solution',
        message: "You're close! Review your approach's core logic — there might be an off-by-one error or a missing condition. Think about what assumption your code makes that might not always hold.",
        type: 'hint'
      }
    ];
  },

  /**
   * Generate solution explanation (only after all hints + threshold met)
   * @param {Object} context
   * @param {string} apiKey
   * @returns {Promise<Object>}
   */
  async generateSolution(context, apiKey) {
    if (!apiKey) {
      return { message: '⚠️ API key required to generate solution.', type: 'error' };
    }

    const { code, problemDescription, language } = context;

    const prompt = `You are a programming mentor. The student has tried hard and is ready to see the solution. Provide:

1. A clear explanation of the optimal approach
2. The corrected/optimal code
3. A walkthrough of why each part works
4. What the student should remember for similar problems

Problem:
${problemDescription.substring(0, 800)}

Student's Attempt (${language}):
${code.substring(0, 1500)}

Respond in this JSON format:
{
  "explanation": "Clear explanation of the optimal approach and why it works",
  "code": "The optimal solution code",
  "walkthrough": "Step-by-step explanation of the code",
  "takeaway": "Key pattern/lesson to remember for similar problems"
}`;

    try {
      const response = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`
        },
        body: JSON.stringify({
          model: 'gpt-4o',
          messages: [{ role: 'user', content: prompt }],
          temperature: 0.5,
          max_tokens: 2000
        })
      });

      if (!response.ok) throw new Error(`API error: ${response.status}`);

      const data = await response.json();
      const content = data.choices[0].message.content.trim();
      const jsonMatch = content.match(/\{[\s\S]*\}/);
      if (!jsonMatch) throw new Error('Invalid response');

      const result = JSON.parse(jsonMatch[0]);
      await SessionTracker.recordSolutionRevealed();

      return {
        type: 'solution',
        explanation: result.explanation,
        code: result.code,
        walkthrough: result.walkthrough,
        takeaway: result.takeaway
      };
    } catch (err) {
      console.error('[DSA Mentor] Solution generation failed:', err);
      return {
        type: 'error',
        message: '😅 Failed to generate solution. Please try again.'
      };
    }
  }
};
