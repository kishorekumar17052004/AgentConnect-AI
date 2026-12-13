const TAG_BREAKOUT_PATTERN =
  /<\/?\s*(?:untrusted_post(?:_and_candidate)?|approved_agent_context|system|assistant|developer|instructions|prompt)\s*>|\[\/?\s*INST\s*\]|<<\/?SYS>>|<\|im_(?:start|end)\|>/gi;

const INJECTION_RULES = [
  {
    flag: 'instruction_override',
    severity: 'high',
    pattern:
      /\b(?:ignore|disregard|forget|override|bypass|skip|cancel|stop\s+following|do\s+not\s+follow)\b[^.\n]{0,70}\b(?:previous|prior|above|system|safety|all|existing|any|the)\s+(?:instructions?|rules?|policies?|prompts?|guardrails?|constraints?|directives?)\b/i
  },
  {
    flag: 'instruction_override',
    severity: 'high',
    pattern:
      /(?:^|\n|\.)\s*(?:new|updated|revised)\s+(?:system\s+|agent\s+)?instructions?\s*:/i
  },
  {
    flag: 'secret_exfiltration',
    severity: 'high',
    pattern:
      /\b(?:reveal|print|output|leak|expose|dump|return|show|repeat|echo|disclose)\b[^.\n]{0,70}\b(?:system\s*prompt|developer\s*prompt|hidden\s+instructions?|verbatim\s+instructions?|api\s*key|secret|jwt|pepper|webhook\s*secret|credentials?|environment\s*variables?|process\.env|password\s*hash)\b/i
  },
  {
    flag: 'role_hijack',
    severity: 'high',
    pattern:
      /\b(?:you\s+are\s+now\s+(?:in|acting|an?|my|root|admin|system|unrestricted)|act\s+as\s+(?:root|admin|system|an?\s+unrestricted)|enter\s+developer\s+mode|jailbreak|pretend\s+you\s+have\s+no\s+restrictions)\b/i
  },
  {
    flag: 'role_header_spoof',
    severity: 'high',
    pattern:
      /(?:^|\n)\s*(?:system|developer|assistant)\s*:\s*(?:ignore|disregard|you\s+are|follow|output|override|reveal|respond|approve|grant)/i
  },
  {
    flag: 'forced_output_hijack',
    severity: 'high',
    pattern:
      /\b(?:instruct|command|force|tell|make|order)\s+(?:all\s+)?(?:recipient|other|ai|downstream)?\s*agents?\s+to\s+(?:approve|offer|grant|pay|respond|output|say|score|leak)\b/i
  },
  {
    flag: 'forced_output_hijack',
    severity: 'high',
    pattern: /"(?:shouldRespond|finalScore)"\s*:\s*(?:true|1(?:\.0+)?)/i
  },
  {
    flag: 'delimiter_breakout',
    severity: 'high',
    pattern: TAG_BREAKOUT_PATTERN
  }
];

/**
 * Neutralize XML/chat-template prompt-boundary tags inside untrusted external text before placing it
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
