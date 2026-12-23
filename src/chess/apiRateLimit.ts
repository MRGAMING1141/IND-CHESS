export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

export interface SlidingWindowLimiterOptions {
  maxRequests: number;
  windowMs: number;
  maxBuckets?: number;
}

export const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(self), microphone=(), geolocation=()',
};

export const API_NO_STORE_HEADERS: Readonly<Record<string, string>> = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
};

export function extractClientIp(
  forwardedForHeader: string | string[] | undefined,
  remoteAddress: string | undefined,
): string {
  const firstForwarded =
    typeof forwardedForHeader === 'string'
      ? forwardedForHeader.split(',')[0]?.trim()
      : Array.isArray(forwardedForHeader)
        ? forwardedForHeader[0]?.trim()
        : '';
  const candidate = (firstForwarded || remoteAddress || 'unknown').trim().slice(0, 128);
  return candidate.length > 0 ? candidate : 'unknown';
}

export function createSlidingWindowLimiter(options: SlidingWindowLimiterOptions) {
  const maxRequests = Math.max(1, Math.floor(options.maxRequests));
  const windowMs = Math.max(1_000, Math.floor(options.windowMs));
  const maxBuckets = Math.max(16, Math.floor(options.maxBuckets ?? 4_000));
  const buckets = new Map<string, number[]>();

  function pruneExpired(nowMs: number) {
    const cutoff = nowMs - windowMs;
    for (const [key, timestamps] of buckets.entries()) {
      const kept = timestamps.filter((ts) => ts > cutoff);
      if (kept.length === 0) {
        buckets.delete(key);
      } else if (kept.length !== timestamps.length) {
        buckets.set(key, kept);
      }
    }
  }

  function check(rawKey: string, nowMs: number = Date.now()): RateLimitResult {
    const key = rawKey.trim().slice(0, 160) || 'unknown';
    const cutoff = nowMs - windowMs;

    if (buckets.size > maxBuckets) {
      pruneExpired(nowMs);
      while (buckets.size > maxBuckets) {
        const oldestKey = buckets.keys().next().value;
        if (oldestKey === undefined) break;
        buckets.delete(oldestKey);
      }
    }

    const existing = buckets.get(key) ?? [];
    const active = existing.filter((ts) => ts > cutoff);

    if (active.length >= maxRequests) {
      const oldestInWindow = active[0] ?? nowMs;
      const retryAfterMs = Math.max(1_000, oldestInWindow + windowMs - nowMs);
      buckets.set(key, active);
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds: Math.ceil(retryAfterMs / 1_000),
      };
    }

    active.push(nowMs);
    buckets.set(key, active);
    return {
      allowed: true,
      remaining: Math.max(0, maxRequests - active.length),
      retryAfterSeconds: 0,
    };
  }

  function reset() {
    buckets.clear();
  }

  return { check, reset };
}
