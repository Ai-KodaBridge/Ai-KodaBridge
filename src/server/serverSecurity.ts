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
