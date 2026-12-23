import assert from 'node:assert/strict';
import test from 'node:test';
import {
  API_NO_STORE_HEADERS,
  SECURITY_HEADERS,
  createSlidingWindowLimiter,
  extractClientIp,
} from './apiRateLimit.ts';

test('extractClientIp prefers first forwarded IP and falls back safely', () => {
  assert.equal(extractClientIp('203.0.113.7, 10.0.0.1', '127.0.0.1'), '203.0.113.7');
  assert.equal(extractClientIp(['198.51.100.4', '10.0.0.2'], '127.0.0.1'), '198.51.100.4');
  assert.equal(extractClientIp(undefined, '10.0.0.9'), '10.0.0.9');
  assert.equal(extractClientIp('   ', undefined), 'unknown');
  assert.equal(extractClientIp('a'.repeat(300), undefined).length, 128);
});

test('sliding window limiter enforces limit and releases after window expires', () => {
  const limiter = createSlidingWindowLimiter({ maxRequests: 3, windowMs: 10_000 });
  const t0 = 1_000_000;

  assert.deepEqual(limiter.check('ip-a', t0), {
    allowed: true,
    remaining: 2,
    retryAfterSeconds: 0,
  });
  assert.equal(limiter.check('ip-a', t0 + 1_000).remaining, 1);
  assert.equal(limiter.check('ip-a', t0 + 2_000).remaining, 0);

  const blocked = limiter.check('ip-a', t0 + 3_000);
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.remaining, 0);
  assert.equal(blocked.retryAfterSeconds, 7);

  // Separate client key is unaffected
  assert.equal(limiter.check('ip-b', t0 + 3_000).allowed, true);

  // Once oldest timestamp leaves the window, request is allowed again
  const allowedAgain = limiter.check('ip-a', t0 + 10_001);
  assert.equal(allowedAgain.allowed, true);
  assert.equal(allowedAgain.remaining, 0);
});

test('sliding window limiter bounds tracked buckets', () => {
  const limiter = createSlidingWindowLimiter({ maxRequests: 2, windowMs: 60_000, maxBuckets: 16 });
  const t0 = 500_000;
  for (let i = 0; i < 40; i++) {
    assert.equal(limiter.check(`client-${i}`, t0 + i).allowed, true);
  }
  // Earliest key was evicted when maxBuckets was exceeded
  assert.equal(limiter.check('client-0', t0 + 50).remaining, 1);
});

test('security headers do not set X-Frame-Options (iframe-safe) and disable API caching', () => {
  assert.equal(SECURITY_HEADERS['X-Content-Type-Options'], 'nosniff');
  assert.equal(SECURITY_HEADERS['Referrer-Policy'], 'strict-origin-when-cross-origin');
  assert.equal('X-Frame-Options' in SECURITY_HEADERS, false);
  assert.equal(API_NO_STORE_HEADERS['Cache-Control'], 'no-store');
  assert.equal(API_NO_STORE_HEADERS['X-Content-Type-Options'], 'nosniff');
});
