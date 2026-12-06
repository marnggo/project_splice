import type { Store } from './store.ts';
import type { AgentStep, DriverEvent, Emit, Mode, RunState } from './types.ts';

// Concurrency model: architecture.md §5. Correctness comes from epoch fencing in the reducer;
// aborting here only stops work early.

export interface Driver {
  plan(s: RunState, emit: Emit, signal: AbortSignal): Promise<void>;
  runStep(step: AgentStep, s: RunState, emit: Emit, signal: AbortSignal): Promise<void>;
  synthesize(s: RunState, emit: Emit, signal: AbortSignal): Promise<void>;
}

export const isAbort = (err: unknown) => err instanceof Error && err.name === 'AbortError';

export function delay(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.reject(signal.reason);
  if (ms <= 0) return Promise.resolve(); // tests run replay at scale 0
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(t);
      reject(signal.reason);
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

export const firstIncomplete = (s: RunState) =>
  s.steps.find((i) => i.status === 'queued' || i.status === 'stale' || i.status === 'paused' || i.status === 'error') ??
  null;

export function createRunner(store: Store, drivers: Partial<Record<Mode, Driver>>) {
  let current: { epoch: number; controller: AbortController } | null = null;

  async function drive(epoch: number, signal: AbortSignal) {
    const get = store.getState;
    const emit: Emit = (e) => {
      if (!signal.aborted) store.dispatch({ ...e, epoch } as DriverEvent);
    };
    const fail = (message: string) => emit({ type: 'FAIL', stepId: null, message, at: Date.now() });
    try {
      const driver = drivers[get().mode];
      if (!driver) throw new Error(`${get().mode} mode is not available`);

      if (!get().planComplete) await driver.plan(get(), emit, signal);
      if (signal.aborted) return;
      if (!get().planComplete) throw new Error('Planner finished without a plan');

      for (let next = firstIncomplete(get()); next; next = firstIncomplete(get())) {
        const id = next.id;
        await driver.runStep(next, get(), emit, signal);
        if (signal.aborted) return;
        // a driver that returns without finishing must not spin this loop forever
        if (get().steps.find((i) => i.id === id)?.status !== 'completed') throw new Error(`"${next.title}" did not complete`);
      }

      if (get().synthesis.status !== 'completed') {
        await driver.synthesize(get(), emit, signal);
        if (!signal.aborted && get().synthesis.status !== 'completed') throw new Error('Synthesis did not complete');
      }
    } catch (err) {
      if (!signal.aborted && !isAbort(err)) fail(err instanceof Error ? err.message : String(err));
    }
  }

  function reconcile(s: RunState) {
    if (current && current.epoch !== s.epoch) {
      current.controller.abort(new DOMException('Run interrupted', 'AbortError'));
      current = null;
    }
    if ((s.status === 'planning' || s.status === 'running') && !current) {
      const run = { epoch: s.epoch, controller: new AbortController() };
      current = run;
      // start outside the dispatch that triggered us
      queueMicrotask(() => {
        if (current !== run) return;
        void drive(run.epoch, run.controller.signal).finally(() => {
          if (current === run) current = null;
        });
      });
    }
  }

  const unsubscribe = store.subscribe(reconcile);
  reconcile(store.getState());

  return {
    dispose() {
      unsubscribe();
      current?.controller.abort(new DOMException('Disposed', 'AbortError'));
      current = null;
    },
  };
}
