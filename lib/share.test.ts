import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { rateLimit } from './rate-limit.ts';
import { fixtureState } from './run/drivers/replay.ts';
import { initialState } from './run/reducer.ts';
import { ReplayFixtureSchema } from './run/types.ts';
import { decodeRun, encodeRun } from './share.ts';

const fx = ReplayFixtureSchema.parse(JSON.parse(readFileSync(new URL('../fixtures/runs/rfc-audit.json', import.meta.url), 'utf8')));

test('share: round-trips a run and freezes in-flight work', () => {
  const s = fixtureState(fx, 3, initialState());
  const running = { ...s, status: 'running' as const, epoch: 9, steps: s.steps.map((i, k) => (k === 3 ? { ...i, status: 'running' as const, output: 'half' } : i)) };
  const hash = encodeRun(running);
  const back = decodeRun(`#${hash}`);
  assert.ok(back);
  assert.equal(back.status, 'paused');
  assert.equal(back.steps[3].status, 'paused');
  assert.equal(back.steps[3].output, 'half');
  assert.equal(back.epoch, 0);
  assert.deepEqual(back.steps.slice(0, 3), running.steps.slice(0, 3));
  assert.ok(hash.length < 8000, `full 3-step run fits a URL (${hash.length} chars)`);
});

test('share: rejects junk and tampered payloads', () => {
  assert.equal(decodeRun('#r=garbage'), null);
  assert.equal(decodeRun('#other=1'), null);
  assert.equal(decodeRun(''), null);
  const tampered = encodeRun({ ...initialState(), goal: 'x'.repeat(600) }); // goal over 500 chars
  assert.equal(decodeRun(tampered), null);
});

test('rate limit: allows `limit` hits per window, then reports retry-after', () => {
  const key = `test-${Math.random()}`;
  for (let i = 0; i < 3; i++) assert.equal(rateLimit(key, 3, 1000, 10_000 + i).ok, true);
  const blocked = rateLimit(key, 3, 1000, 10_500);
  assert.deepEqual(blocked, { ok: false, retryAfterSec: 1 });
  assert.equal(rateLimit(key, 3, 1000, 11_001).ok, true, 'window slides');
});
