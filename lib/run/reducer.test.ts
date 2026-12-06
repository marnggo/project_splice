// Self-checks from architecture.md §5.6. Run: npm test  (node --test, native TS stripping)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { matchTool } from '../tools.ts';
import { createReplayDriver } from './drivers/replay.ts';
import { initialState, newStep, reducer } from './reducer.ts';
import { createRunner } from './runner.ts';
import { createStore } from './store.ts';
import { ReplayFixtureSchema, type ExecutionEvent, type ReplayFixture, type RunState } from './types.ts';

const load = (p: string) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const fixtures: Record<string, ReplayFixture> = Object.fromEntries(
  ['meal-kit', 'rfc-audit', 'gtm-launch'].map((id) => [id, ReplayFixtureSchema.parse(load(`../../fixtures/runs/${id}.json`))]),
);

const run = (s: RunState, ...events: ExecutionEvent[]) => events.reduce(reducer, s);

/** A replay run with 3 completed steps and completed synthesis. */
function completedRun(): RunState {
  const s = run(initialState(), { type: 'START', mode: 'replay', goal: 'g', fixtureId: 'meal-kit', at: 0 });
  const done = (id: string) => ({ ...newStep({ id, title: id, tool: 'web_search' as const, rationale: '' }), status: 'completed' as const, output: `${id} out`, attempt: 1 });
  return {
    ...s,
    status: 'completed',
    planComplete: true,
    steps: [done('a'), done('b'), done('c')],
    synthesis: { ...s.synthesis, status: 'completed', output: 'final', attempt: 1 },
  };
}

test('fixtures are valid and step ids are unique', () => {
  for (const fx of Object.values(fixtures)) {
    const ids = fx.plan.steps.map((st) => st.id);
    assert.equal(new Set(ids).size, ids.length, fx.id);
  }
});

test('1. a driver event from an old epoch is dropped', () => {
  const s = run(initialState(), { type: 'START', mode: 'replay', goal: 'g', fixtureId: 'meal-kit', at: 0 });
  const stale = { type: 'PLAN_STEP', epoch: s.epoch - 1, index: 0, step: { id: 'x', title: 'x', tool: 'web_search', rationale: '' } } as const;
  assert.equal(reducer(s, stale), s);
});

test('2. pause folds elapsed time and freezes the step', () => {
  let s = run(initialState(), { type: 'START', mode: 'replay', goal: 'g', fixtureId: 'meal-kit', at: 0 });
  s = run(s, { type: 'PLAN_STEP', epoch: s.epoch, index: 0, step: { id: 'a', title: 'a', tool: 'synthesize', rationale: '' } });
  s = run(s, { type: 'PLAN_DONE', epoch: s.epoch, usage: { inputTokens: 1, outputTokens: 1 }, at: 0 });
  s = run(s, { type: 'STEP_START', epoch: s.epoch, stepId: 'a', fresh: true, at: 1000 }, { type: 'PAUSE', at: 1500 });
  assert.equal(s.steps[0].elapsedMs, 500);
  assert.equal(s.steps[0].status, 'paused');
  assert.equal(s.status, 'paused');
  assert.equal(s.activeStartedAt, null);
});

test('3. editing a step stales it and everything downstream, never upstream', () => {
  const s0 = completedRun();
  const s = run(s0, { type: 'EDIT_BEGIN', stepId: 'b', at: 0 }, { type: 'EDIT_COMMIT', stepId: 'b', title: 'B2', prompt: 'p', at: 0 });
  assert.deepEqual(s.steps.map((i) => i.status), ['completed', 'stale', 'stale']);
  assert.equal(s.steps[0], s0.steps[0], 'upstream object untouched');
  assert.equal(s.steps[1].title, 'B2');
  assert.equal(s.synthesis.status, 'stale');
  assert.equal(s.status, 'paused');
  assert.equal(s.editingStepId, null);
});

test('4. deleting the paused step removes it and stales downstream', () => {
  let s = completedRun();
  s = { ...s, status: 'running', steps: s.steps.map((i) => (i.id === 'b' ? { ...i, status: 'running' } : i.id === 'c' ? { ...i, status: 'queued', output: '' } : i)), synthesis: { ...s.synthesis, status: 'queued', output: '' } };
  s = run(s, { type: 'PAUSE', at: 0 }, { type: 'STEP_DELETE', stepId: 'b', at: 0 });
  assert.deepEqual(s.steps.map((i) => [i.id, i.status]), [['a', 'completed'], ['c', 'queued']]);
  assert.equal(s.selectedStepId, 'c');
});

test('5. resume and pause are idempotent', () => {
  let s: RunState = { ...completedRun(), status: 'paused' };
  s = { ...s, synthesis: { ...s.synthesis, status: 'queued', output: '' } };
  const e = s.epoch;
  s = run(s, { type: 'RESUME', at: 0 }, { type: 'RESUME', at: 0 });
  assert.equal(s.epoch, e + 1);
  const e2 = s.epoch;
  s = run(s, { type: 'PAUSE', at: 0 }, { type: 'PAUSE', at: 0 });
  assert.equal(s.epoch, e2 + 1);
});

/** Resolves once `pred` holds, checking on every store change. */
const until = (store: ReturnType<typeof createStore>, pred: (s: RunState) => boolean) =>
  new Promise<void>((resolve, reject) => {
    if (pred(store.getState())) return resolve();
    const t = setTimeout(() => reject(new Error(`timeout; status=${store.getState().status}`)), 10_000);
    const off = store.subscribe((s) => {
      if (pred(s)) {
        clearTimeout(t);
        off();
        resolve();
      }
    });
  });

test('6. runner: pause mid-stream, resume in place, output matches recording exactly', async () => {
  const fx = fixtures['rfc-audit'];
  const store = createStore(initialState());
  const runner = createRunner(store, { replay: createReplayDriver(fixtures, 0) });

  store.dispatch({ type: 'START', mode: 'replay', goal: fx.goal, fixtureId: fx.id, at: Date.now() });
  const first = fx.plan.steps[0].id;
  let deltas = 0;
  const off = store.subscribe((s) => {
    const st = s.steps.find((i) => i.id === first);
    if (st?.status === 'running' && st.output && ++deltas === 3) store.dispatch({ type: 'PAUSE', at: Date.now() });
  });
  await until(store, (s) => s.status === 'paused');
  off();

  const partial = store.getState().steps[0].output;
  assert.ok(partial.length > 0 && partial.length < fx.plan.steps[0].output.length, 'paused mid-stream');
  await new Promise((r) => setTimeout(r, 30)); // let any in-flight timer fire; it must be fenced out
  assert.equal(store.getState().steps[0].output, partial, 'nothing leaked after pause');

  store.dispatch({ type: 'RESUME', at: Date.now() });
  await until(store, (s) => s.status === 'completed');
  const s = store.getState();
  assert.deepEqual(s.steps.map((i) => i.output), fx.plan.steps.map((i) => i.output));
  assert.equal(s.synthesis.output, fx.synthesis.output);
  assert.equal(s.steps[0].attempt, 1, 'resume is not a regeneration');
  runner.dispose();
});

test('6b. runner: edit upstream after completion regenerates downstream only', async () => {
  const fx = fixtures['meal-kit'];
  const store = createStore(initialState());
  const runner = createRunner(store, { replay: createReplayDriver(fixtures, 0) });
  store.dispatch({ type: 'START', mode: 'replay', goal: fx.goal, fixtureId: fx.id, at: Date.now() });
  await until(store, (s) => s.status === 'completed');

  const target = fx.plan.steps[3].id;
  store.dispatch({ type: 'EDIT_BEGIN', stepId: target, at: Date.now() });
  store.dispatch({ type: 'EDIT_COMMIT', stepId: target, title: 'Edited', prompt: null, at: Date.now() });
  store.dispatch({ type: 'RESUME', at: Date.now() });
  await until(store, (s) => s.status === 'completed');

  assert.deepEqual(store.getState().steps.map((i) => i.attempt), [1, 1, 1, 2, 2, 2]);
  // a fresh re-run times itself from zero (scale 0 ⇒ well under a second)
  assert.ok(store.getState().steps[3].elapsedMs < 1000);
  runner.dispose();
});

test('mock tool matching picks the best keyword overlap, else fallback', () => {
  const fx = { entries: [{ keywords: ['pricing'], result: 'P' }, { keywords: ['market share', 'competitor'], result: 'C' }], fallback: 'F' };
  assert.equal(matchTool(fx, 'Competitor market share in 2026'), 'C');
  assert.equal(matchTool(fx, 'Read the pricing page'), 'P');
  assert.equal(matchTool(fx, 'unrelated'), 'F');
});
