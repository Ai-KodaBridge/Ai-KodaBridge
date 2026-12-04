import { isSafeRelativePath, normalizeWorkspacePath } from '../shared/workspaceUtils.ts';

export const MAX_FILE_BYTES = 512 * 1024;
export const MAX_AI_PROMPT_CHARS = 8000;
export const MAX_MEMORY_CHARS = 500;
export const MAX_WS_PAYLOAD_BYTES = 2 * 1024 * 1024;

export function sanitizeHostHeader(rawHost: string | undefined, fallbackPort = 3000): string {
  const fallback = `localhost:${fallbackPort}`;
  if (!rawHost || typeof rawHost !== 'string') return fallback;
  const candidate = rawHost.split(',')[0].trim();
  if (!candidate || candidate.length > 253) return fallback;
  if (!/^[a-zA-Z0-9.-]+(?::\d{1,5})?$/.test(candidate)) {
    return fallback;
  }
  if (candidate.startsWith('.') || candidate.startsWith('-') || candidate.includes('..')) {
    return fallback;
  }
  const portPart = candidate.includes(':') ? Number(candidate.split(':')[1]) : null;
  if (portPart !== null && (Number.isNaN(portPart) || portPart < 1 || portPart > 65535)) {
    return fallback;
  }
  return candidate;
}

export function sanitizeWsLabel(raw: string | null | undefined, fallback: string): string {
  if (!raw || typeof raw !== 'string') return fallback;
  const cleaned = raw.replace(/[\r\n\t\0<>]/g, ' ').replace(/\s+/g, ' ').trim();
  return cleaned ? cleaned.slice(0, 60) : fallback;
}

export function sanitizeWsClientId(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return /^[a-zA-Z0-9_-]{4,64}$/.test(trimmed) ? trimmed : null;
}

export function sanitizeFilePathsList(raw: unknown, maxCount = 1500): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    if (!isSafeRelativePath(item)) continue;
    try {
      const normalized = normalizeWorkspacePath(item);
      seen.add(normalized);
      if (seen.size >= maxCount) break;
    } catch {
      // skip invalid paths
    }
  }
  return Array.from(seen).sort();
}

export function isWithinByteLimit(text: string, maxBytes = MAX_FILE_BYTES): boolean {
  return Buffer.byteLength(text, 'utf8') <= maxBytes;
}

export function createRateLimiter(windowMs: number, maxRequests: number) {
  const buckets = new Map<string, number[]>();

  return function allowRequest(key: string, now = Date.now()): boolean {
    const bucket = buckets.get(key) ?? [];
    const recent = bucket.filter((ts) => now - ts < windowMs);
    if (recent.length >= maxRequests) {
      buckets.set(key, recent);
      return false;
    }
    recent.push(now);
    buckets.set(key, recent);
    if (buckets.size > 2000) {
      for (const [k, list] of buckets.entries()) {
        if (list.every((ts) => now - ts >= windowMs)) {
          buckets.delete(k);
        }
      }
    }
    return true;
  };
}

function isPrivateOrReservedIpv4Parts(parts: number[]): boolean {
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a >= 224) return true;
  return false;
}

export function isPrivateOrReservedHostname(rawHostname: string): boolean {
  if (!rawHostname || typeof rawHostname !== 'string') return true;
  const host = rawHostname.replace(/^\[|\]$/g, '').replace(/\.$/, '').toLowerCase().trim();
  if (!host) return true;

  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localdomain')
  ) {
    return true;
  }

  // Reject single-label hostnames or integer/hex IP encodings (e.g. 2130706433, 0x7f000001)
  if (!host.includes('.') && !host.includes(':')) {
    return true;
  }
  if (/^(?:0x[0-9a-f]+|0[0-7]+|\d+)$/i.test(host)) {
    return true;
  }

  // Dotted IPv4 (strict decimal check; reject leading-zero octal tricks like 0177.0.0.1)
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) {
    const rawParts = host.split('.');
    if (rawParts.some((p) => p.length > 1 && p.startsWith('0'))) return true;
    const parts = rawParts.map((p) => Number(p));
    return isPrivateOrReservedIpv4Parts(parts);
  }
  // Reject octal/hex dotted IPv4 tricks like 0177.0.0.1
  if (/^[0-9a-fx]+\.[0-9a-fx]+\.[0-9a-fx]+\.[0-9a-fx]+$/i.test(host)) {
    return true;
  }

  // IPv6 checks
  if (host.includes(':')) {
    if (host === '::' || host === '::1' || host === '0:0:0:0:0:0:0:1') return true;
    const mappedIpv4 = host.match(/::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mappedIpv4) {
      const parts = mappedIpv4[1].split('.').map((p) => Number(p));
      return isPrivateOrReservedIpv4Parts(parts);
    }
    const firstHextet = host.split(':').find((h) => h.length > 0) || '';
    if (/^(?:fc|fd)[0-9a-f]{2}$/i.test(firstHextet)) return true;
    if (/^fe[89ab][0-9a-f]$/i.test(firstHextet)) return true;
  }

  return false;
}

export function validateSafeExternalUrl(
  rawUrl: string
): { ok: true; url: URL } | { ok: false; reason: string } {
  if (!rawUrl || typeof rawUrl !== 'string') {
    return { ok: false, reason: 'URL не вказано' };
  }
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048) {
    return { ok: false, reason: 'Некоректна довжина URL' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, reason: 'Невалідний формат URL (потрібен https:// або http://)' };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { ok: false, reason: 'Дозволені лише протоколи http та https' };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, reason: 'URL з обліковими даними заборонено' };
  }
  if (isPrivateOrReservedHostname(parsed.hostname)) {
    return { ok: false, reason: 'Доступ до локальних та внутрішніх адрес заблоковано (SSRF захист)' };
  }

  return { ok: true, url: parsed };
}

