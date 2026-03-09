/**
 * Approach Detector — classifies user code as brute force, better, or optimal.
 * Uses heuristic analysis first, then falls back to LLM for accuracy.
 */
const ApproachDetector = {
  /**
   * Heuristic patterns for approach detection.
   * Applied before LLM call to give instant feedback.
   */
  PATTERNS: {
    bruteForce: {
      indicators: [
        // Nested loops
        { regex: /for\s*\(.*\)\s*\{[^}]*for\s*\(/s, weight: 3, name: 'nested_for_loops' },
        { regex: /for\s+\w+\s+in\s+.*:\s*\n\s+for\s+\w+\s+in\s/s, weight: 3, name: 'nested_python_loops' },
        { regex: /while\s*\(.*\)\s*\{[^}]*while\s*\(/s, weight: 3, name: 'nested_while_loops' },
        // Triple nested
        { regex: /for\s*\([^)]*\)[^{]*\{[^}]*for\s*\([^)]*\)[^{]*\{[^}]*for\s*\(/, weight: 5, name: 'triple_nested' },
        // Brute force recursion without memo
        { regex: /function\s+\w+\([^)]*\)\s*\{[^}]*return\s+\w+\([^)]*\)\s*\+\s*\w+\(/s, weight: 2, name: 'recursive_no_memo' },
      ],
      label: 'Brute Force',
      emoji: '🐢'
    },
    better: {
      indicators: [
        // Hash map usage
        { regex: /new\s+(Map|Set|HashMap|HashSet)\s*\(/, weight: 2, name: 'hash_structure' },
        { regex: /(map|dict|set|hashmap)\s*[=(<]/, weight: 2, name: 'hash_variable' },
        { regex: /\{\}/, weight: 1, name: 'object_literal' },
        // Sorting
        { regex: /\.sort\s*\(/, weight: 2, name: 'sorting' },
        { regex: /sorted\s*\(/, weight: 2, name: 'python_sorted' },
        // Single pass with hash
        { regex: /for\s*\([^)]*\)[^{}]*\{[^}]*(map|set|hash|dict)\.(get|set|has|add|delete)/s, weight: 3, name: 'single_pass_hash' },
      ],
      label: 'Better',
      emoji: '⚡'
    },
    optimal: {
      indicators: [
        // Two pointers
        { regex: /(left|right|lo|hi|start|end)\s*=\s*\d+[^]*?(left|right|lo|hi|start|end)\s*=/, weight: 3, name: 'two_pointers' },
        { regex: /while\s*\(\s*(left|lo|start)\s*<\s*(right|hi|end)\s*\)/, weight: 4, name: 'two_pointer_while' },
        // Sliding window
        { regex: /(window|slide|shrink|expand)/, weight: 2, name: 'sliding_window_keyword' },
        // Dynamic programming
        { regex: /\b(dp|memo|tabulation)\b/, weight: 3, name: 'dp_keyword' },
        { regex: /dp\s*\[/, weight: 3, name: 'dp_array' },
        { regex: /memo\s*\[/, weight: 3, name: 'memo_array' },
        // Binary search
        { regex: /(mid|middle)\s*=\s*.*\/(2|\>\>)/, weight: 3, name: 'binary_search' },
        { regex: /Math\.floor\s*\(\s*\(.*\+.*\)\s*\/\s*2\s*\)/, weight: 4, name: 'binary_search_mid' },
        // Greedy
        { regex: /greedy|optimal|minimize|maximize/, weight: 1, name: 'greedy_keyword' },
        // Stack/Queue
        { regex: /stack\s*[.=[]|\.push\s*\(|\.pop\s*\(/, weight: 2, name: 'stack_usage' },
        // Prefix sum
        { regex: /prefix|cumulative|running\s*sum/, weight: 2, name: 'prefix_sum' },
      ],
      label: 'Optimal',
      emoji: '🚀'
    }
  },

  /**
   * Analyze code using heuristics and return detected approach
   * @param {string} code - User's code
   * @returns {{ approach: string, confidence: number, emoji: string, complexity: string, details: string[] }}
   */
  detectHeuristic(code) {
    if (!code || code.trim().length < 10) {
      return { approach: 'Unknown', confidence: 0, emoji: '❓', complexity: '', details: [] };
    }

    const scores = { bruteForce: 0, better: 0, optimal: 0 };
    const matchedDetails = { bruteForce: [], better: [], optimal: [] };

    for (const [approach, config] of Object.entries(this.PATTERNS)) {
      for (const indicator of config.indicators) {
        if (indicator.regex.test(code)) {
          scores[approach] += indicator.weight;
          matchedDetails[approach].push(indicator.name);
        }
      }
    }

    // Determine winner
    const entries = Object.entries(scores);
    entries.sort((a, b) => b[1] - a[1]);

    const [topApproach, topScore] = entries[0];
    const [, secondScore] = entries[1];

    if (topScore === 0) {
      return { approach: 'Unknown', confidence: 0, emoji: '❓', complexity: '', details: [] };
    }

    const confidence = Math.min(topScore / (topScore + secondScore + 1) * 100, 95);
    const config = this.PATTERNS[topApproach];

    // Estimate complexity
    const complexity = this._estimateComplexity(code, topApproach);

    return {
      approach: config.label,
      confidence: Math.round(confidence),
      emoji: config.emoji,
      complexity,
      details: matchedDetails[topApproach]
    };
  },

  /**
   * Estimate time complexity from code structure
   * @private
   */
  _estimateComplexity(code, approach) {
    if (approach === 'bruteForce') {
      // Check nesting depth
      const tripleNested = /(for|while)[^}]*\{[^}]*(for|while)[^}]*\{[^}]*(for|while)/s.test(code);
      if (tripleNested) return 'O(n³)';
      return 'O(n²)';
    }
    if (approach === 'better') {
      if (/\.sort\s*\(|sorted\s*\(/.test(code)) return 'O(n log n)';
      return 'O(n)';
    }
    if (approach === 'optimal') {
      if (/dp\s*\[|memo\s*\[/.test(code)) return 'O(n)';
      if (/(mid|middle)\s*=/.test(code)) return 'O(log n)';
      return 'O(n)';
    }
    return '';
  },

  /**
   * Full approach detection via LLM (called after heuristic for validation)
   * @param {string} code - User's code
   * @param {string} problemDescription - Problem text
   * @param {string} apiKey - OpenAI API key
   * @returns {Promise<Object>}
   */
  async detectWithLLM(code, problemDescription, apiKey) {
    if (!apiKey) return this.detectHeuristic(code);

    const prompt = `You are analyzing a LeetCode solution. Classify the approach and respond in EXACTLY this JSON format, no other text:

{
  "approach": "Brute Force" | "Better" | "Optimal" | "Wrong Approach",
  "complexity_time": "O(...)",
  "complexity_space": "O(...)",
  "technique": "brief name like 'nested loops', 'hash map', 'two pointers', etc.",
  "explanation": "one sentence explaining why this is classified this way",
  "can_improve": true/false,
  "improvement_hint": "one sentence hint about a better approach (empty if already optimal)"
}

Problem: ${problemDescription.substring(0, 500)}

Code:
${code.substring(0, 2000)}`;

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
          temperature: 0.3,
          max_tokens: 300
        })
      });

      if (!response.ok) {
        if (response.status === 429) {
          return { ...this.detectHeuristic(code), rateLimited: true };
        }
        throw new Error(`API error: ${response.status}`);
      }

      const data = await response.json();
      const content = data.choices[0].message.content.trim();

      // Extract JSON from response (handle markdown code blocks)
      const jsonMatch = content.match(/\{[\s\S]*\}/);
      if (!jsonMatch) return this.detectHeuristic(code);

      const result = JSON.parse(jsonMatch[0]);

      // Map to our format
      const emojiMap = {
        'Brute Force': '🐢',
        'Better': '⚡',
        'Optimal': '🚀',
        'Wrong Approach': '⚠️'
      };

      return {
        approach: result.approach,
        confidence: 90,
        emoji: emojiMap[result.approach] || '❓',
        complexity: result.complexity_time,
        spaceComplexity: result.complexity_space,
        technique: result.technique,
        explanation: result.explanation,
        canImprove: result.can_improve,
        improvementHint: result.improvement_hint,
        fromLLM: true
      };
    } catch (err) {
      console.warn('[DSA Mentor] LLM approach detection failed:', err.message);
      return this.detectHeuristic(code);
    }
  }
};
