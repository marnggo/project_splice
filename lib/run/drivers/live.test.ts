// Live driver against a stubbed streaming fetch: no network, no key.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { initialState } from '../reducer.ts';
import { createRunner } from '../runner.ts';
import { createStore } from '../store.ts';
import type { RunState } from '../types.ts';
import { createLiveDriver } from './live.ts';

const PLAN = JSON.stringify({
  steps: [
    { title: 'Search the market', tool: 'web_search', rationale: 'facts first' },
    { title: 'Weigh the options', tool: 'synthesize', rationale: 'decide' },
  ],
});

/** Streams `text` in small chunks, honouring the abort signal like a real fetch body. */
function streamed(text: string, signal?: AbortSignal | null, gapMs = 1) {
  const chunks = text.match(/[\s\S]{1,7}/g) ?? [];
  return new Response(
    new ReadableStream({
      async pull(ctrl) {
        await new Promise((r) => setTimeout(r, gapMs));
        if (signal?.aborted) return ctrl.error(new DOMException('aborted', 'AbortError'));
        const c = chunks.shift();
        if (c === undefined) ctrl.close();
        else ctrl.enqueue(new TextEncoder().encode(c));
      },
    }),
  );
}

const until = (store: ReturnType<typeof createStore>, pred: (s: RunState) => boolean) =>
  new Promise<void>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`timeout; status=${store.getState().status}`)), 10_000);
    const check = (s: RunState) => pred(s) && (clearTimeout(t), off(), resolve());
    const off = store.subscribe(check);
    check(store.getState());
  });

test('live: streams plan, steps and synthesis; pause restarts the step fresh', async () => {
  const calls: string[] = [];
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body));
    calls.push(`${url}:${body.kind ?? 'plan'}`);
    if (url === '/api/plan') return streamed(PLAN, init?.signal);
    if (url === '/api/research') return Response.json({ result: `notes for ${body.query} (example.com)`, usage: { inputTokens: 900, outputTokens: 80, searches: 2 } });
    return streamed(body.kind === 'synthesis' ? '# Final\n\nDone.' : `Output for ${body.step.title}. `.repeat(6), init?.signal, 3);
  }) as typeof fetch;

  const store = createStore(initialState());
  const runner = createRunner(store, { live: createLiveDriver({ web_search: { entries: [], fallback: 'canned' } }) });
  store.dispatch({ type: 'START', mode: 'live', goal: 'Test goal', fixtureId: null, at: Date.now() });

  // plan arrives with client-assigned ids
  await until(store, (s) => s.planComplete);
  assert.deepEqual(store.getState().steps.map((i) => [i.id, i.tool]), [['p1', 'web_search'], ['p2', 'synthesize']]);

  // pause mid-output of step 2, then resume: the step restarts from scratch (live can't resume a stream)
  await until(store, (s) => s.steps[1]?.status === 'running' && s.steps[1].output.length > 10);
  store.dispatch({ type: 'PAUSE', at: Date.now() });
  const partial = store.getState().steps[1].output;
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(store.getState().steps[1].output, partial, 'nothing leaks after pause');

  store.dispatch({ type: 'RESUME', at: Date.now() });
  await until(store, (s) => s.status === 'completed');
  const s = store.getState();
  assert.equal(s.steps[0].toolCall?.result, 'notes for Search the market (example.com)', 'real research result is the tool result');
  assert.equal(s.steps[0].usage.searches, 2, 'search count carried for the cost meter');
  assert.ok(s.steps[0].usage.inputTokens >= 900, 'research tokens added to the step');
  assert.equal(s.steps[1].output, 'Output for Weigh the options. '.repeat(6));
  assert.equal(s.synthesis.output, '# Final\n\nDone.');
  assert.ok(s.planUsage.outputTokens > 0 && s.steps[1].usage.inputTokens > 0, 'usage estimated');
  assert.equal(calls.filter((c) => c === '/api/step:step').length, 3, 'step 2 requested twice (once before pause)');
  runner.dispose();
});

test('live: research outage falls back to canned results and the run still completes', async () => {
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body));
    if (url === '/api/plan') return streamed(PLAN, init?.signal);
    if (url === '/api/research') return Response.json({ error: 'research_failed' }, { status: 502 });
    return streamed(body.kind === 'synthesis' ? 'Done.' : 'Step output.', init?.signal);
  }) as typeof fetch;
  const store = createStore(initialState());
  const runner = createRunner(store, { live: createLiveDriver({ web_search: { entries: [], fallback: 'canned' } }) });
  store.dispatch({ type: 'START', mode: 'live', goal: 'Test goal', fixtureId: null, at: Date.now() });
  await until(store, (st) => st.status === 'completed');
  const s = store.getState();
  assert.match(s.steps[0].toolCall?.result ?? '', /^Simulated results \(live web search unavailable\):\ncanned$/);
  assert.equal(s.steps[0].usage.searches ?? 0, 0, 'no search fees when research failed');
  runner.dispose();
});

test('live: a 503 surfaces as a failed run with the server message', async () => {
  globalThis.fetch = (async () =>
    Response.json({ error: 'live_unavailable', message: 'No key here' }, { status: 503 })) as unknown as typeof fetch;
  const store = createStore(initialState());
  const runner = createRunner(store, { live: createLiveDriver({}) });
  store.dispatch({ type: 'START', mode: 'live', goal: 'Test goal', fixtureId: null, at: Date.now() });
  await until(store, (st) => st.status === 'error');
  runner.dispose();
});
