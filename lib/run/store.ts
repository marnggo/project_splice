import { reducer } from './reducer.ts';
import type { ExecutionEvent, RunState } from './types.ts';

export type Store = ReturnType<typeof createStore>;

/** Synchronous store: getState() is fresh the moment dispatch returns (useReducer is not). */
export function createStore(initial: RunState) {
  let state = initial;
  const listeners = new Set<(s: RunState) => void>();
  return {
    getState: () => state,
    dispatch(e: ExecutionEvent) {
      const next = reducer(state, e);
      if (next === state) return;
      state = next;
      listeners.forEach((l) => l(state));
    },
    subscribe(l: (s: RunState) => void) {
      listeners.add(l);
      return () => void listeners.delete(l);
    },
  };
}
