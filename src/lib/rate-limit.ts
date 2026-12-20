export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  /** Unix epoch timestamp (ms) when the oldest counted request leaves the window. */
  resetAt: number;
}

export interface RateLimitStore {
  /** Record a hit if allowed, or leave state unchanged if limited. */
  consume(key: string, limit: number, windowMs: number, now?: number): RateLimitResult;
}

/**
 * Sliding-window in-memory rate-limit store.
 * Keeps a clean `RateLimitStore` interface so a distributed backend (e.g.
 * Redis / Upstash) can be swapped in without changing route handlers.
 */
export function createMemoryRateLimitStore(): RateLimitStore {
  const buckets = new Map<string, number[]>();

  return {
    consume(key, limit, windowMs, now = Date.now()) {
      const cutoff = now - windowMs;
      const existing = buckets.get(key) ?? [];
      const active = existing.filter((ts) => ts > cutoff);

      if (active.length >= limit) {
        const oldest = active[0] ?? now;
        buckets.set(key, active);
        return {
          allowed: false,
          limit,
          remaining: 0,
          resetAt: oldest + windowMs,
        };
      }

      active.push(now);
      buckets.set(key, active);

      // Opportunistic sweep to keep unbounded keys from lingering in memory.
      if (buckets.size > 1000) {
        for (const [k, stamps] of buckets) {
          if (stamps.every((ts) => ts <= cutoff)) {
            buckets.delete(k);
          }
        }
      }

      const oldest = active[0] ?? now;
      return {
        allowed: true,
        limit,
        remaining: Math.max(0, limit - active.length),
        resetAt: oldest + windowMs,
      };
    },
  };
}

export const defaultRateLimitStore: RateLimitStore = createMemoryRateLimitStore();

export const UPLOAD_RATE_LIMIT = { limit: 10, windowMs: 60 * 60 * 1000 } as const;
export const CHAT_RATE_LIMIT = { limit: 30, windowMs: 60 * 1000 } as const;

export function rateLimitHeaders(result: RateLimitResult): Record<string, string> {
  const retryAfterSec = Math.max(1, Math.ceil((result.resetAt - Date.now()) / 1000));
  return {
    'X-RateLimit-Limit': String(result.limit),
    'X-RateLimit-Remaining': String(result.remaining),
    'X-RateLimit-Reset': String(Math.ceil(result.resetAt / 1000)),
    ...(result.allowed ? {} : { 'Retry-After': String(retryAfterSec) }),
  };
}

export function rateLimitResponse(
  result: RateLimitResult,
  message = 'Too many requests. Please slow down and try again shortly.',
): Response {
  return Response.json(
    { error: message },
    { status: 429, headers: rateLimitHeaders(result) },
  );
}
