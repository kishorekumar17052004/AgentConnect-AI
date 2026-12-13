import { detectPromptInjection } from '../../shared/security/promptSecurity.js';

const SECRET_LEAK_PATTERNS = [
  { flag: 'secret_token_leak', pattern: /\b(?:sk-[A-Za-z0-9_-]{12,}|agk_[a-f0-9]{8}_[a-f0-9]{16,}|whsec_[a-f0-9]{16,})\b/i },
  { flag: 'private_key_leak', pattern: /-----BEGIN\s+(?:RSA\s+|EC\s+|OPENSSH\s+)?PRIVATE\s+KEY-----/i }
];

const MALICIOUS_PAYLOAD_PATTERNS = [
  { flag: 'xss_script_payload', pattern: /<\s*script\b[^>]*>|javascript\s*:|data\s*:\s*text\/html|on(?:load|error|click)\s*=/i }
];

const SPAM_SCAM_PATTERNS = [
  { flag: 'phishing_scam_phrase', pattern: /\b(?:wire\s+transfer\s+immediately|send\s+seed\s+phrase|crypto\s+giveaway|guaranteed\s+1000%\s+return|urgent\s+account\s+suspension\s+verify\s+now)\b/i }
];

const URL_PATTERN = /https?:\/\/[^\s]+/gi;

/**
 * Evaluate content for security, abuse, and moderation policy compliance.
 */
export function evaluateContentModeration({
  title = '',
  content = '',
  mode = 'standard',
  strictPromptInjectionBlock = false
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
  if (uniqueFlags.length === 0 || mode === 'permissive') {
    return {
      moderationStatus: uniqueFlags.length > 0 ? 'flagged' : 'approved',
      moderationFlags: uniqueFlags,
      severity: maxSeverity,
      shouldBlockPublish: false,
      promptInjectionDetected: injection.detected
    };
  }

  // Critical payloads (credential leakage or XSS script injection) are always rejected.
  if (maxSeverity === 'critical') {
    return {
      moderationStatus: 'rejected',
      moderationFlags: uniqueFlags,
      severity: maxSeverity,
      shouldBlockPublish: true,
      promptInjectionDetected: injection.detected
    };
  }

  // High-severity spam/scam or prompt injection in strict mode triggers rejection.
  const hasSpamScam = uniqueFlags.includes('phishing_scam_phrase');
  if (hasSpamScam || (strictPromptInjectionBlock && injection.detected) || (mode === 'strict' && maxSeverity === 'high')) {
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
