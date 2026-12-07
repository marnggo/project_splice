'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { DEFAULT_FIXTURE_ID, REPLAY_FIXTURES, TOOL_FIXTURES } from '@/fixtures';
import { createLiveDriver } from '@/lib/run/drivers/live';
import { createReplayDriver, fixtureState } from '@/lib/run/drivers/replay';
import { initialState } from '@/lib/run/reducer';
import { createRunner, type Driver } from '@/lib/run/runner';
import { createStore } from '@/lib/run/store';
import type { Mode, RunState } from '@/lib/run/types';
import { decodeRun, encodeRun } from '@/lib/share';

const drivers: Record<Mode, Driver> = {
  replay: createReplayDriver(REPLAY_FIXTURES),
  live: createLiveDriver(TOOL_FIXTURES),
};

/** The only bridge between the run engine and React. UI reads `state`, calls intents. */
export function useAgentRunner() {
  const [store] = useState(() => createStore(initialState()));
  const state = useSyncExternalStore(store.subscribe, store.getState, store.getState);
  const [notice, setNotice] = useState<{ id: number; text: string } | null>(null);
  const liveOk = useRef<boolean | null>(null);
  const [promptsLeft, setPromptsLeft] = useState<number | null>(null); // null until the server answers
  const [outOfPrompts, setOutOfPrompts] = useState(false); // the latest live goal was sent with none left

  const now = () => Date.now();
  const d = store.dispatch;
  const get = store.getState;
  const notify = (text: string) => setNotice({ id: now(), text });

  // Runner lives in an effect so StrictMode's mount→unmount→mount leaves exactly one alive.
  useEffect(() => {
    const runner = createRunner(store, drivers);
    void checkLive();
    if (get().status === 'idle' && get().steps.length === 0) boot();
    return () => runner.dispose();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store]);

  /** A share link wins over the default replay. A shared run loads paused and never auto-runs. */
  function boot() {
    const hash = window.location.hash;
    const shared = decodeRun(hash);
    if (shared) {
      d({ type: 'LOAD', state: shared });
      notify(shared.status === 'completed' ? 'Loaded a shared run.' : 'Loaded a shared run. Press Space to continue it.');
      return;
    }
    if (hash.startsWith('#r=')) notify('That share link couldn’t be read. Showing a recorded run instead.');
    startReplay(DEFAULT_FIXTURE_ID);
  }

  function startReplay(fixtureId: string) {
    const fx = REPLAY_FIXTURES[fixtureId];
    if (fx) d({ type: 'START', mode: 'replay', goal: fx.goal, fixtureId, at: now() });
  }

  /** Asks the server whether it has a model key, and how many live prompts this visitor has left. */
  async function checkLive() {
    try {
      const res = await (await fetch('/api/plan')).json();
      liveOk.current = res.live === true;
      if (typeof res.promptsLeft === 'number') setPromptsLeft(res.promptsLeft);
    } catch {
      liveOk.current = false;
    }
  }

  /** Live is offered only if the server has a model key. */
  async function canRunLive() {
    if (liveOk.current === null) await checkLive();
    if (!liveOk.current) notify('Live mode needs an ANTHROPIC_API_KEY on the server. Recorded runs still work.');
    return liveOk.current;
  }

  function togglePause() {
    const s = get();
    if (s.status === 'planning' || s.status === 'running') d({ type: 'PAUSE', at: now() });
    else d({ type: 'RESUME', at: now() });
  }

  function moveSelection(delta: 1 | -1) {
    const s = get();
    const ids = s.steps.map((i) => i.id);
    if (!ids.length) return;
    const at = s.selectedStepId ? ids.indexOf(s.selectedStepId) : -1;
    const next = at === -1 ? (delta === 1 ? 0 : ids.length - 1) : Math.min(ids.length - 1, Math.max(0, at + delta));
    d({ type: 'SELECT', stepId: ids[next] });
  }

  async function setMode(mode: Mode) {
    if (mode === get().mode) return;
    if (mode === 'replay') return startReplay(DEFAULT_FIXTURE_ID);
    if (await canRunLive()) d({ type: 'START', mode: 'live', goal: '', fixtureId: null, at: now() });
  }

  /** D2: hand a replay run to the real model; everything not yet done runs live from here. */
  async function continueLive() {
    if (get().mode !== 'replay' || !(await canRunLive())) return;
    const s = get();
    d({ type: 'LOAD', state: { ...s, mode: 'live', fixtureId: null } });
    d({ type: 'RESUME', at: now() });
  }

  /** Scrub: restart the recording with everything before `stepId` already done. */
  function replayFrom(stepId: string) {
    const s = get();
    const fx = s.fixtureId ? REPLAY_FIXTURES[s.fixtureId] : undefined;
    const k = fx?.plan.steps.findIndex((r) => r.id === stepId) ?? -1;
    if (!fx || k < 0) return;
    d({ type: 'LOAD', state: { ...fixtureState(fx, k, s), selectedStepId: stepId } });
    d({ type: 'RESUME', at: now() });
  }

  /** Puts the run in the address bar and copies it. */
  async function share() {
    const url = `${location.origin}${location.pathname}#${encodeRun(get())}`;
    history.replaceState(null, '', url);
    try {
      await navigator.clipboard.writeText(url);
      notify('Share link copied.');
    } catch {
      notify('Couldn’t copy automatically. The share link is in the address bar.');
    }
  }

  return {
    state,
    notice,
    startReplay,
    promptsLeft,
    outOfPrompts,
    startLive: (goal: string) => {
      // the server spends a prompt on every new goal, so count it down here rather than re-asking
      setOutOfPrompts(promptsLeft === 0);
      setPromptsLeft((n) => (n === null ? n : Math.max(0, n - 1)));
      d({ type: 'START', mode: 'live', goal: goal.trim(), fixtureId: null, at: now() });
    },
    newGoal: () => d({ type: 'START', mode: 'live', goal: '', fixtureId: null, at: now() }),
    setMode,
    continueLive,
    replayFrom,
    share,
    restart: () => startReplay(get().fixtureId ?? DEFAULT_FIXTURE_ID),
    togglePause,
    select: (stepId: string | null) => d({ type: 'SELECT', stepId }),
    moveSelection,
    beginEdit: (stepId: string) => d({ type: 'EDIT_BEGIN', stepId, at: now() }),
    cancelEdit: () => d({ type: 'EDIT_CANCEL' }),
    commitEdit: (stepId: string, title: string, prompt: string | null) =>
      d({ type: 'EDIT_COMMIT', stepId, title, prompt, at: now() }),
    deleteStep: (stepId: string) => d({ type: 'STEP_DELETE', stepId, at: now() }),
    load: (s: RunState) => d({ type: 'LOAD', state: s }),
  };
}

export type AgentRunner = ReturnType<typeof useAgentRunner>;
