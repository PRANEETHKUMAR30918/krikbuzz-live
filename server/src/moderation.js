// Layered chat moderation: fast deterministic toxicity/abuse filter + optional LLM verification.

const ABUSIVE_PATTERNS = [
  // Profanity & slurs (with obfuscation & censored-vowel support like f*ck, sh*t, b!tch)
  /\bf[\W_u*@#]*c[\W_]*k/i,
  /\bs[\W_]*h[\W_i*1!@#]*t/i,
  /\bb[\W_i*1!@#]*t[\W_]*c[\W_]*h/i,
  /\ba[\W_]*s[\W_]*s[\W_]*h[\W_o*0@#]*l[\W_]*e/i,
  /\ba\*{2,}h?o?l?e?/i,
  /\bb[\W_]*a[\W_]*s[\W_]*t[\W_]*a[\W_]*r[\W_]*d/i,
  /\bc[\W_u*@#]*n[\W_]*t/i,
  /\bd[\W_i*1!@#]*c[\W_]*k[\W_]*h?e?a?d?\b/i,
  /\bm[\W_]*o[\W_]*t[\W_]*h[\W_]*e[\W_]*r[\W_]*f/i,
  /\bn[\W_]*i[\W_]*g[\W_]*g[\W_]*(a|e|er)/i,
  /\bf[\W_]*a[\W_]*g[\W_]*g?o?t?/i,
  /\br[\W_]*e[\W_]*t[\W_]*a[\W_]*r[\W_]*d/i,
  /\bs[\W_]*l[\W_]*u[\W_]*t/i,
  /\bw[\W_]*h[\W_]*o[\W_]*r[\W_]*e/i,
  // Common Hinglish abuse
  /\b(bhenchod|madarchod|chutiya|gandu|harami|kamina|kutte|kutta|bsdk|mc|bc|randi|launde?baaz)\b/i,
  // Threats / self-harm encouragement / severe harassment
  /\b(kill\s+your\s*self|kys|go\s+die|i\s+will\s+kill\s+you|i'?ll\s+murder\s+you|hope\s+you\s+die|bomb\s+the\s+stadium)\b/i,
  /\b(you\s+are\s+(an?\s+)?(idiot|moron|trash|loser|pathetic|worthless|stupid)|shut\s+the\s+f\w*\s+up|stfu|scammer)\b/i,
];

const SPAM_PATTERNS = [
  /(.)\1{12,}/i, // repeated single character spam
  /(free\s+crypto|click\s+here\s+to\s+win|guaranteed\s+betting\s+fix|match\s+fixing\s+telegram)/i,
];

function normalizeLeet(text) {
  return text
    .toLowerCase()
    .replace(/0/g, 'o')
    .replace(/1/g, 'i')
    .replace(/3/g, 'e')
    .replace(/4/g, 'a')
    .replace(/5/g, 's')
    .replace(/@/g, 'a')
    .replace(/\$/g, 's');
}

export function ruleBasedModerate(text) {
  const raw = String(text || '').trim();
  const normalized = normalizeLeet(raw);

  for (const rx of ABUSIVE_PATTERNS) {
    if (rx.test(raw) || rx.test(normalized)) {
      return {
        allowed: false,
        reason: 'Message blocked for abusive, hateful, or harassing language.',
        category: 'abuse',
        provider: 'rules',
      };
    }
  }

  for (const rx of SPAM_PATTERNS) {
    if (rx.test(raw)) {
      return {
        allowed: false,
        reason: 'Message blocked as spam or prohibited promotion.',
        category: 'spam',
        provider: 'rules',
      };
    }
  }

  return {
    allowed: true,
    reason: null,
    category: null,
    provider: 'rules',
  };
}

export async function moderateMessage(text, aiService = null) {
  const ruleResult = ruleBasedModerate(text);
  if (!ruleResult.allowed) {
    return ruleResult;
  }

  if (aiService?.hasRemoteLLM) {
    let llmResult;
    try {
      llmResult = await aiService.checkModeration(text);
      if (llmResult && llmResult.allowed === false) {
        return {
          allowed: false,
          reason: llmResult.reason || 'Message flagged by AI moderation for violating community guidelines.',
          category: llmResult.category || 'ai-flagged',
          provider: aiService.provider,
        };
      }
    } catch {
      return {
        allowed: false,
        unavailable: true,
        reason: 'AI moderation is temporarily unavailable. Please retry shortly.',
        category: 'moderation-unavailable',
        provider: aiService.provider,
      };
    }
    if (!llmResult || typeof llmResult.allowed !== 'boolean') {
      return {
        allowed: false,
        unavailable: true,
        reason: 'AI moderation returned an invalid response. Please retry shortly.',
        category: 'moderation-unavailable',
        provider: aiService.provider,
      };
    }
  }

  return ruleResult;
}
