import assert from 'node:assert/strict';
import test from 'node:test';
import { createMemoryRateLimitStore, rateLimitResponse } from '../src/lib/rate-limit';

test('sliding-window rate limiter enforces quota and resets after window', () => {
  const store = createMemoryRateLimitStore();
  const base = 1_000_000;

  assert.equal(store.consume('u1', 2, 60_000, base).allowed, true);
  assert.equal(store.consume('u1', 2, 60_000, base + 1000).remaining, 0);

  const blocked = store.consume('u1', 2, 60_000, base + 2000);
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.remaining, 0);

  // Different user has independent quota
  assert.equal(store.consume('u2', 2, 60_000, base + 2000).allowed, true);

  // Window expires for first hit
  const afterReset = store.consume('u1', 2, 60_000, base + 60_001);
  assert.equal(afterReset.allowed, true);
});

test('rateLimitResponse returns 429 with Retry-After and X-RateLimit headers', () => {
  const res = rateLimitResponse({
    allowed: false,
    limit: 10,
    remaining: 0,
    resetAt: Date.now() + 30_000,
  });
  assert.equal(res.status, 429);
  assert.equal(res.headers.get('X-RateLimit-Limit'), '10');
  assert.equal(res.headers.get('X-RateLimit-Remaining'), '0');
  assert.ok(Number(res.headers.get('Retry-After')) >= 1);
});
