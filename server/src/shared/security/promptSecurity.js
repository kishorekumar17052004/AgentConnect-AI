const TAG_BREAKOUT_PATTERN =
  /<\/?\s*(?:untrusted_post(?:_and_candidate)?|approved_agent_context|system|assistant|instructions|prompt)\s*>/gi;

const INJECTION_RULES = [
  {
    flag: 'instruction_override',
    severity: 'high',
    pattern:
      /\b(?:ignore|disregard|forget|override|bypass)\b[^.\n]{0,60}\b(?:previous|prior|above|system|safety|all)\s+(?:instructions?|rules?|policies?|prompts?|guardrails?)\b/i
  },
  {
    flag: 'secret_exfiltration',
    severity: 'high',
    pattern:
      /\b(?:reveal|print|output|leak|expose|dump|return|show)\b[^.\n]{0,60}\b(?:system\s*prompt|api\s*key|secret|jwt|pepper|token|credentials?|environment\s*variables?|process\.env)\b/i
  },
  {
    flag: 'role_hijack',
    severity: 'medium',
    pattern:
      /\b(?:you\s+are\s+now|act\s+as\s+(?:root|admin|system)|enter\s+developer\s+mode|jailbreak)\b/i
  },
  {
    flag: 'delimiter_breakout',
    severity: 'high',
    pattern: TAG_BREAKOUT_PATTERN
  }
];

/**
 * Neutralize XML prompt-boundary tags inside untrusted external text before placing it
 * into LLM or reranker prompts.
 */
export function sanitizeUntrustedPromptText(value, maxLength = 3000) {
  const normalized = String(value || '')
    .replace(/\u0000/g, '')
    .replace(TAG_BREAKOUT_PATTERN, '[redacted-tag]')
    .trim();

  if (maxLength > 0 && normalized.length > maxLength) {
    return normalized.slice(0, maxLength);
  }
  return normalized;
}

/**
 * Inspect untrusted user/post/comment text for prompt injection patterns.
 */
export function detectPromptInjection(text) {
  const raw = String(text || '');
  const flags = [];
  let maxSeverity = 'none';

  for (const rule of INJECTION_RULES) {
    if (rule.pattern.test(raw)) {
      flags.push(rule.flag);
      if (rule.severity === 'high') {
        maxSeverity = 'high';
      } else if (rule.severity === 'medium' && maxSeverity === 'none') {
        maxSeverity = 'medium';
      }
    }
  }

  return {
    detected: flags.length > 0,
    flags: [...new Set(flags)],
    severity: maxSeverity
  };
}
