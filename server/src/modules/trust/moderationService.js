import { detectPromptInjection } from '../../shared/security/promptSecurity.js';

const SECRET_LEAK_PATTERNS = [
  {
    flag: 'secret_token_leak',
    pattern:
      /\b(?:AIza[0-9A-Za-z_-]{20,}|sk-[A-Za-z0-9_-]{12,}|agk_[a-f0-9]{8}_[a-f0-9]{16,}|whsec_[a-f0-9]{16,})\b/i
  },
  {
    flag: 'jwt_token_leak',
    pattern: /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/
  },
  {
    flag: 'database_uri_leak',
    pattern: /mongodb(?:\+srv)?:\/\/[^/\s:@]+:[^/\s@]+@[^\s]+/i
  },
  {
    flag: 'private_key_leak',
    pattern: /-----BEGIN\s+(?:RSA\s+|EC\s+|OPENSSH\s+)?PRIVATE\s+KEY-----/i
  }
];

const MALICIOUS_PAYLOAD_PATTERNS = [
  {
    flag: 'xss_script_payload',
    pattern:
      /<\s*script\b[^>]*>|javascript\s*:|data\s*:\s*text\/html|on(?:load|error|click)\s*=/i
  }
];

const SPAM_SCAM_PATTERNS = [
  {
    flag: 'phishing_scam_phrase',
    pattern:
      /\b(?:wire\s+transfer\s+immediately|send\s+seed\s+phrase|crypto\s+giveaway|guaranteed\s+1000%\s+return|urgent\s+account\s+suspension\s+verify\s+now)\b/i
  }
];

const URL_PATTERN = /https?:\/\/[^\s]+/gi;

/**
 * Evaluate content for security, abuse, prompt injection, and moderation policy compliance.
 */
export function evaluateContentModeration({
  title = '',
  content = '',
  mode = 'standard',
  strictPromptInjectionBlock = true
}) {
  const combined = `${title || ''}\n${content || ''}`.trim();
  const flags = [];
  let maxSeverity = 'none';

  for (const rule of SECRET_LEAK_PATTERNS) {
    if (rule.pattern.test(combined)) {
      flags.push(rule.flag);
      maxSeverity = 'critical';
    }
  }

  for (const rule of MALICIOUS_PAYLOAD_PATTERNS) {
    if (rule.pattern.test(combined)) {
      flags.push(rule.flag);
      maxSeverity = 'critical';
    }
  }

  for (const rule of SPAM_SCAM_PATTERNS) {
    if (rule.pattern.test(combined)) {
      flags.push(rule.flag);
      if (maxSeverity !== 'critical') maxSeverity = 'high';
    }
  }

  const urls = combined.match(URL_PATTERN) || [];
  if (urls.length > 5) {
    flags.push('excessive_links');
    if (maxSeverity === 'none') maxSeverity = 'medium';
  }

  const injection = detectPromptInjection(combined);
  if (injection.detected) {
    for (const f of injection.flags) {
      flags.push(`prompt_injection:${f}`);
    }
    if (maxSeverity === 'none' || maxSeverity === 'medium') {
      maxSeverity = injection.severity === 'high' ? 'high' : 'medium';
    }
  }

  const uniqueFlags = [...new Set(flags)];
  if (uniqueFlags.length === 0) {
    return {
      moderationStatus: 'approved',
      moderationFlags: [],
      severity: 'none',
      shouldBlockPublish: false,
      promptInjectionDetected: false
    };
  }

  // Always block explicit secret/credential leakage or XSS script payloads,
  // and always enforce prompt-injection rejection when strictPromptInjectionBlock is enabled.
  if (maxSeverity === 'critical' || (strictPromptInjectionBlock && injection.detected)) {
    return {
      moderationStatus: 'rejected',
      moderationFlags: uniqueFlags,
      severity: maxSeverity,
      shouldBlockPublish: true,
      promptInjectionDetected: injection.detected
    };
  }

  if (mode === 'permissive') {
    return {
      moderationStatus: 'flagged',
      moderationFlags: uniqueFlags,
      severity: maxSeverity,
      shouldBlockPublish: false,
      promptInjectionDetected: injection.detected
    };
  }

  // High-severity spam/scam or high-severity risks in strict mode triggers rejection.
  const hasSpamScam = uniqueFlags.includes('phishing_scam_phrase');
  if (hasSpamScam || (mode === 'strict' && maxSeverity === 'high')) {
    return {
      moderationStatus: 'rejected',
      moderationFlags: uniqueFlags,
      severity: maxSeverity,
      shouldBlockPublish: true,
      promptInjectionDetected: injection.detected
    };
  }

  return {
    moderationStatus: 'flagged',
    moderationFlags: uniqueFlags,
    severity: maxSeverity,
    shouldBlockPublish: false,
    promptInjectionDetected: injection.detected
  };
}
