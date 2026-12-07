// The sliding-window limiter, and claimRun's in-memory fallback (one live prompt per IP, ever).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rateLimit } from './rate-limit.ts';

const DAY = 24 * 60 * 60_000;

test('one run per IP per day: the second is refused until the day has passed', () => {
  const t0 = 1_000_000;
  assert.equal(rateLimit('run:1.2.3.4', 1, DAY, t0).ok, true);
  const second = rateLimit('run:1.2.3.4', 1, DAY, t0 + 60_000);
  assert.equal(second.ok, false);
  assert.ok(!second.ok && second.retryAfterSec > 23 * 3600);
  assert.equal(rateLimit('run:5.6.7.8', 1, DAY, t0 + 60_000).ok, true, 'other visitors are unaffected');
  assert.equal(rateLimit('run:1.2.3.4', 1, DAY, t0 + DAY + 1).ok, true);
});

test('one live prompt per IP, ever (Infinity window): never frees up', () => {
  assert.equal(rateLimit('run:9.9.9.9', 1, Infinity, 0).ok, true);
  assert.equal(rateLimit('run:9.9.9.9', 1, Infinity, 365 * DAY).ok, false);
  assert.equal(rateLimit('run:8.8.8.8', 1, Infinity, 365 * DAY).ok, true, 'other visitors are unaffected');
});
