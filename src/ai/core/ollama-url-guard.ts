import { lookup } from 'dns/promises';
import { isIP } from 'net';

export type OllamaConnectionMode = 'direct_lan' | 'backend_https';

export interface ValidatedOllamaUrl {
  normalizedUrl: string;
  connectionMode: OllamaConnectionMode;
  hostname: string;
}

const BLOCKED_METADATA_HOSTS = new Set([
  'metadata.google.internal',
  'metadata.goog',
  'metadata',
  'instance-data',
]);

function parseIpv4Octets(ip: string): number[] | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  const nums = parts.map((p) => Number(p));
  if (nums.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return null;
  }
  return nums;
}

export function isBlockedMetadataOrUnspecifiedIp(ip: string): boolean {
  const lower = ip
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/g, '');
  if (lower === '0.0.0.0' || lower === '::' || lower === '0:0:0:0:0:0:0:0') {
    return true;
  }
  if (lower.startsWith('fe80:') || lower.startsWith('fd00:ec2:')) {
    return true;
  }

  const mappedV4 = lower.startsWith('::ffff:') ? lower.slice(7) : lower;
  const octets = parseIpv4Octets(mappedV4);
  if (!octets) return false;
  const [a, b] = octets;

  // Link-local / Cloud instance metadata (169.254.0.0/16) & unspecified (0.0.0.0/8)
  if (a === 0) return true;
  if (a === 169 && b === 254) return true;
  // Shared CGNAT / Tailscale internal range (100.64.0.0/10) blocked from cloud SSRF
  if (a === 100 && b >= 64 && b <= 127) return true;
  // Broadcast / multicast / reserved
  if (a >= 224) return true;

  return false;
}

export function isPrivateLanOrLoopbackHost(hostname: string): boolean {
  const lower = hostname
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/g, '');
  if (
    lower === 'localhost' ||
    lower === '127.0.0.1' ||
    lower === '::1' ||
    lower.endsWith('.local') ||
    lower.endsWith('.lan') ||
    lower.endsWith('.home')
  ) {
    return true;
  }

  if (lower.startsWith('fc') || lower.startsWith('fd')) {
    return true;
  }

  const mappedV4 = lower.startsWith('::ffff:') ? lower.slice(7) : lower;
  const octets = parseIpv4Octets(mappedV4);
  if (!octets) return false;
  const [a, b] = octets;

  if (a === 127) return true;
  if (a === 10) return true;
  if (a === 192 && b === 168) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  return false;
}

/**
 * Classifies and validates a user's Personal Ollama URL with strict SSRF protection:
 * - Blocks metadata IPs (169.254.169.254, 0.0.0.0, metadata.google.internal), embedded creds, and non-http(s) schemes.
 * - Classifies private LAN/localhost addresses as `direct_lan` (executed ONLY from the user's phone on home Wi-Fi, never by the cloud backend).
 * - Requires `https://` for any public internet host (`backend_https`).
 */
export function validateAndClassifyOllamaUrl(
  rawUrl: string,
): ValidatedOllamaUrl {
  const trimmed = (rawUrl ?? '').trim();
  if (!trimmed) {
    throw new Error('Personal Ollama URL cannot be empty.');
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(
      'Enter a valid URL such as https://ollama.yourdomain.com or http://192.168.1.50:11434.',
    );
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Personal Ollama URL must start with https:// or http://.');
  }

  if (parsed.username || parsed.password) {
    throw new Error(
      'Personal Ollama URL cannot contain embedded usernames or passwords.',
    );
  }

  const hostname = parsed.hostname.trim().toLowerCase();
  if (!hostname || BLOCKED_METADATA_HOSTS.has(hostname)) {
    throw new Error('That host address is not allowed for security reasons.');
  }

  if (isBlockedMetadataOrUnspecifiedIp(hostname)) {
    throw new Error(
      'Cloud metadata or link-local IP addresses are blocked for security reasons.',
    );
  }

  const cleanPath = parsed.pathname
    .replace(/\/api\/(generate|chat|tags)\/?$/i, '')
    .replace(/\/+$/, '');
  const normalizedUrl = `${parsed.protocol}//${parsed.host}${cleanPath}`;

  if (isPrivateLanOrLoopbackHost(hostname)) {
    return {
      normalizedUrl,
      connectionMode: 'direct_lan',
      hostname,
    };
  }

  if (parsed.protocol !== 'https:') {
    throw new Error(
      'Public Personal Ollama URLs must use https:// for encryption. Use http:// only for your private home Wi-Fi LAN IP (e.g. http://192.168.1.50:11434).',
    );
  }

  return {
    normalizedUrl,
    connectionMode: 'backend_https',
    hostname,
  };
}

/**
 * Runtime DNS SSRF check executed immediately before the cloud NestJS backend
 * sends an outbound HTTPS request to a user-supplied `backend_https` Ollama URL.
 */
export async function assertPublicHttpsOllamaSafe(
  rawUrl: string,
): Promise<ValidatedOllamaUrl> {
  const validated = validateAndClassifyOllamaUrl(rawUrl);
  if (validated.connectionMode !== 'backend_https') {
    throw new Error(
      'Private LAN Ollama URLs run directly from your phone over Wi-Fi and cannot be dialed by the cloud backend.',
    );
  }

  const bareHost = validated.hostname.replace(/^\[|\]$/g, '');
  if (isIP(bareHost)) {
    if (
      isBlockedMetadataOrUnspecifiedIp(bareHost) ||
      isPrivateLanOrLoopbackHost(bareHost)
    ) {
      throw new Error(
        'Resolved host IP is private or restricted and cannot be dialed from the backend.',
      );
    }
    return validated;
  }

  let addresses: Array<{ address: string }>;
  try {
    addresses = await lookup(bareHost, { all: true });
  } catch {
    throw new Error(
      'Could not resolve that Personal Ollama hostname. Check the URL and try again.',
    );
  }

  if (!addresses || addresses.length === 0) {
    throw new Error('Could not resolve that Personal Ollama hostname.');
  }

  for (const entry of addresses) {
    if (
      isBlockedMetadataOrUnspecifiedIp(entry.address) ||
      isPrivateLanOrLoopbackHost(entry.address)
    ) {
      throw new Error(
        'That hostname resolves to a private or restricted IP address and is blocked by SSRF protection.',
      );
    }
  }

  return validated;
}
