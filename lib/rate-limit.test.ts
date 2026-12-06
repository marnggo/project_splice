// The live allowance (lib/api.ts claimRun): one new goal per IP per day.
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
