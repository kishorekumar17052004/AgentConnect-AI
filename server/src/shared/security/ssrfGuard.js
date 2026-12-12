import net from 'node:net';
import dns from 'node:dns/promises';

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata.google.internal',
  'metadata'
]);

const BLOCKED_SUFFIXES = ['.localhost', '.local', '.internal', '.home', '.lan'];

/**
 * Return true if an IPv4/IPv6 literal falls in loopback, private, link-local, or reserved ranges.
 */
export function isPrivateOrReservedIp(ip) {
  if (!ip) return true;
  const normalized = ip.toLowerCase().replace(/^\[|\]$/g, '');

  if (normalized.startsWith('::ffff:')) {
    return isPrivateOrReservedIp(normalized.slice(7));
  }

  const version = net.isIP(normalized);
  if (version === 4) {
    const parts = normalized.split('.').map(Number);
    const [a, b] = parts;
    if (a === 0) return true; // 0.0.0.0/8
    if (a === 10) return true; // 10.0.0.0/8
    if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
    if (a === 127) return true; // 127.0.0.0/8 loopback
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
    if (a === 192 && b === 168) return true; // 192.168.0.0/16
    if (a >= 224) return true; // multicast / reserved
    return false;
  }

  if (version === 6) {
    if (normalized === '::' || normalized === '::1') return true;
    if (normalized.startsWith('fe80:')) return true; // link-local
    if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true; // ULA
    if (normalized.startsWith('ff')) return true; // multicast
    return false;
  }

  return false;
}

/**
 * Validate a webhook URL statically to prevent SSRF to internal/local destinations.
 * @param {string} rawUrl
 * @param {{ requireHttps?: boolean }} [options]
 */
export function validateWebhookUrl(rawUrl, { requireHttps = false } = {}) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { valid: false, reason: 'Webhook URL must be a valid URL' };
  }

  const allowedProtocols = requireHttps ? ['https:'] : ['https:', 'http:'];
  if (!allowedProtocols.includes(parsed.protocol)) {
    return {
      valid: false,
      reason: requireHttps
        ? 'Webhook URL must use HTTPS'
        : 'Webhook URL must use HTTP or HTTPS'
    };
  }

  if (parsed.username || parsed.password) {
    return { valid: false, reason: 'Webhook URL must not contain embedded credentials' };
  }

  const hostname = parsed.hostname.toLowerCase();
  if (
    BLOCKED_HOSTNAMES.has(hostname) ||
    BLOCKED_SUFFIXES.some((suffix) => hostname.endsWith(suffix))
  ) {
    return { valid: false, reason: 'Webhook URL cannot target local or internal hosts' };
  }

  const cleanHost = hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(cleanHost) && isPrivateOrReservedIp(cleanHost)) {
    return { valid: false, reason: 'Webhook URL cannot target private or reserved IP ranges' };
  }

  return { valid: true, url: parsed.toString() };
}

/**
 * Revalidate webhook destination at delivery time, including DNS resolution
 * against private, loopback, link-local, or reserved IP ranges (DNS rebinding guard).
 */
export async function validateWebhookDestination(
  rawUrl,
  { requireHttps = false, dnsLookupImpl = dns.lookup } = {}
) {
  const staticCheck = validateWebhookUrl(rawUrl, { requireHttps });
  if (!staticCheck.valid) {
    return staticCheck;
  }

  const parsed = new URL(staticCheck.url);
  const cleanHost = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (net.isIP(cleanHost)) {
    return staticCheck;
  }

  let resolved;
  try {
    resolved = await dnsLookupImpl(cleanHost, { all: true });
  } catch (err) {
    return {
      valid: false,
      reason: `Webhook destination DNS resolution failed: ${err?.message || 'lookup error'}`
    };
  }

  if (!Array.isArray(resolved) || resolved.length === 0) {
    return { valid: false, reason: 'Webhook destination resolved to no IP addresses' };
  }

  for (const record of resolved) {
    if (isPrivateOrReservedIp(record.address)) {
      return {
        valid: false,
        reason: 'Webhook destination resolved to a private or reserved IP address'
      };
    }
  }

  return { valid: true, url: staticCheck.url, resolvedAddresses: resolved.map((r) => r.address) };
}
