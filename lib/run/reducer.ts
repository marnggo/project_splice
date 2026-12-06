import {
  SYNTHESIS_ID,
  type AgentStep,
  type ExecutionEvent,
  type Mode,
  type PlannedStep,
  type RunState,
  type Usage,
} from './types.ts';

// Transition table: icm/stages/01_architecture/output/architecture.md §4.

export const zeroUsage = (): Usage => ({ inputTokens: 0, outputTokens: 0 });

export function newStep(p: PlannedStep, status: AgentStep['status'] = 'queued'): AgentStep {
  return {
    ...p,
    prompt: null,
    status,
    phase: null,
    toolCall: null,
    output: '',
    usage: zeroUsage(),
    elapsedMs: 0,
    attempt: 0,
    error: null,
  };
}

const newSynthesis = () =>
  newStep({ id: SYNTHESIS_ID, title: 'Final synthesis', tool: 'synthesize', rationale: '' });

export function initialState(mode: Mode = 'replay', goal = '', fixtureId: string | null = null): RunState {
  return {
    v: 1,
    mode,
    fixtureId,
    goal,
    status: 'idle',
    planComplete: false,
    planUsage: zeroUsage(),
    steps: [],
    synthesis: newSynthesis(),
    epoch: 0,
    activeStartedAt: null,
    selectedStepId: null,
    editingStepId: null,
  };
}

/** Steps plus synthesis, in run order. */
export const allItems = (s: RunState) => [...s.steps, s.synthesis];
export const activeItem = (s: RunState) =>
  allItems(s).find((i) => i.status === 'running' || i.status === 'paused') ?? null;

function patch(s: RunState, id: string, fn: (i: AgentStep) => AgentStep): RunState {
  if (id === SYNTHESIS_ID) return { ...s, synthesis: fn(s.synthesis) };
  return { ...s, steps: s.steps.map((i) => (i.id === id ? fn(i) : i)) };
}

/** Bank the running item's elapsed time. */
function fold(s: RunState, at: number): RunState {
  if (s.activeStartedAt === null) return s;
  const started = s.activeStartedAt;
  const running = allItems(s).find((i) => i.status === 'running');
  const next = { ...s, activeStartedAt: null };
  return running
    ? patch(next, running.id, (i) => ({ ...i, elapsedMs: i.elapsedMs + Math.max(0, at - started) }))
    : next;
}

function pause(s: RunState, at: number): RunState {
  if (s.status !== 'planning' && s.status !== 'running') return s;
  const f = fold(s, at);
  const running = allItems(f).find((i) => i.status === 'running');
  const p = running ? patch(f, running.id, (i) => ({ ...i, status: 'paused' })) : f;
  return { ...p, status: 'paused', epoch: s.epoch + 1 };
}

const hasOutput = (i: AgentStep) =>
  i.status === 'completed' || i.status === 'paused' || i.status === 'error' || i.status === 'running';

/** Mark index ≥ from (and synthesis) stale if they produced anything. Upstream is never touched. */
function invalidateFrom(s: RunState, from: number): RunState {
  const stale = (i: AgentStep): AgentStep => (hasOutput(i) ? { ...i, status: 'stale', phase: null } : i);
  return {
    ...s,
    steps: s.steps.map((i, k) => (k >= from ? stale(i) : i)),
    synthesis: stale(s.synthesis),
    status: s.status === 'completed' ? 'paused' : s.status,
  };
}

const editable = (s: RunState, id: string) => {
  const step = s.steps.find((i) => i.id === id);
  return !!step && step.status !== 'streaming-plan';
};

export function reducer(s: RunState, e: ExecutionEvent): RunState {
  // Rule zero: driver events from an older epoch, or arriving when nothing should run, are dropped.
  if ('epoch' in e && (e.epoch !== s.epoch || (s.status !== 'planning' && s.status !== 'running'))) return s;

  switch (e.type) {
    case 'START': {
      const fresh = initialState(e.mode, e.goal, e.fixtureId);
      return {
        ...fresh,
        epoch: s.epoch + 1,
        status: e.mode === 'live' && !e.goal ? 'idle' : 'planning',
      };
    }

    case 'PAUSE':
      return pause(s, e.at);

    case 'RESUME': {
      if ((s.status !== 'paused' && s.status !== 'error') || s.editingStepId !== null) return s;
      const status = s.synthesis.status === 'completed' ? 'completed' : s.planComplete ? 'running' : 'planning';
      return { ...s, status, epoch: s.epoch + 1 };
    }

    case 'SELECT':
      return { ...s, selectedStepId: e.stepId };

    case 'EDIT_BEGIN': {
      if (!editable(s, e.stepId)) return s;
      return { ...pause(s, e.at), editingStepId: e.stepId, selectedStepId: e.stepId };
    }

    case 'EDIT_CANCEL':
      return { ...s, editingStepId: null };

    case 'EDIT_COMMIT': {
      if (s.editingStepId !== e.stepId) return s;
      const idx = s.steps.findIndex((i) => i.id === e.stepId);
      const edited = patch(s, e.stepId, (i) => ({ ...i, title: e.title, prompt: e.prompt }));
      return { ...invalidateFrom(edited, idx), editingStepId: null };
    }

    case 'STEP_DELETE': {
      if (!editable(s, e.stepId)) return s;
      const idx = s.steps.findIndex((i) => i.id === e.stepId);
      const p = pause(s, e.at);
      const steps = p.steps.filter((i) => i.id !== e.stepId);
      const neighbor = steps[idx] ?? steps[idx - 1] ?? null;
      return {
        ...invalidateFrom({ ...p, steps }, idx),
        editingStepId: p.editingStepId === e.stepId ? null : p.editingStepId,
        selectedStepId: neighbor?.id ?? null,
      };
    }

    case 'LOAD': {
      const l = e.state;
      const freeze = (i: AgentStep): AgentStep => (i.status === 'running' ? { ...i, status: 'paused' } : i);
      const status =
        l.synthesis.status === 'completed'
          ? 'completed'
          : l.status === 'planning' || l.status === 'running'
            ? 'paused'
            : l.status;
      return {
        ...l,
        steps: l.steps.map(freeze),
        synthesis: freeze(l.synthesis),
        status,
        epoch: s.epoch + 1,
        activeStartedAt: null,
        editingStepId: null,
      };
    }

    case 'PLAN_STEP': {
      if (e.index > s.steps.length) return s;
      const steps = [...s.steps];
      steps[e.index] = steps[e.index]
        ? { ...steps[e.index], ...e.step }
        : newStep(e.step, 'streaming-plan');
      return { ...s, steps };
    }

    case 'PLAN_DONE':
      return {
        ...s,
        steps: s.steps.map((i) => (i.status === 'streaming-plan' ? { ...i, status: 'queued' } : i)),
        planComplete: true,
        planUsage: e.usage,
        status: 'running',
      };

    case 'STEP_START':
      return {
        ...patch(s, e.stepId, (i) => ({
          ...i,
          ...(e.fresh ? { output: '', toolCall: null, usage: zeroUsage(), phase: null, elapsedMs: 0 } : {}),
          error: null,
          status: 'running',
          attempt:
            i.attempt === 0
              ? 1
              : i.status === 'stale' || i.status === 'error' || i.status === 'completed'
                ? i.attempt + 1
                : i.attempt,
        })),
        activeStartedAt: e.at,
      };

    case 'TOOL_START':
      return patch(s, e.stepId, (i) => ({ ...i, phase: 'tool', toolCall: { query: e.query, result: null } }));

    case 'TOOL_RESULT':
      return patch(s, e.stepId, (i) => ({
        ...i,
        phase: 'output',
        toolCall: i.toolCall ? { ...i.toolCall, result: e.result } : { query: '', result: e.result },
      }));

    case 'STEP_DELTA':
      return patch(s, e.stepId, (i) => {
        const output = i.output + e.text;
        // estimate while streaming; STEP_DONE replaces with the real (or recorded) count
        return { ...i, phase: 'output', output, usage: { ...i.usage, outputTokens: Math.ceil(output.length / 4) } };
      });

    case 'STEP_DONE': {
      const done = patch(fold(s, e.at), e.stepId, (i) => ({ ...i, status: 'completed', phase: null, usage: e.usage }));
      return e.stepId === SYNTHESIS_ID ? { ...done, status: 'completed' } : done;
    }

    case 'FAIL': {
      const f = fold(s, e.at);
      const id = e.stepId ?? activeItem(f)?.id;
      const failed = id ? patch(f, id, (i) => ({ ...i, status: 'error', phase: null, error: e.message })) : f;
      return { ...failed, status: 'error' };
    }
  }
}
