import { delay, type Driver } from '../runner.ts';
import { newStep } from '../reducer.ts';
import { type AgentStep, type Emit, type ReplayFixture, type RunState, type Usage } from '../types.ts';

// Deterministic playback of recorded runs (architecture.md §6.1). Lookup is by step id, so an
// edited step replays its recorded output (decision D2: "simulated" regeneration).

/** mulberry32 seeded from a string: same fixture + step + attempt ⇒ same timing. */
function rng(seed: string) {
  let a = 0;
  for (let i = 0; i < seed.length; i++) a = (Math.imul(31, a) + seed.charCodeAt(i)) | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Recorded {
  toolCall: { query: string; result: string } | null;
  toolMs: number;
  output: string;
  usage: Usage;
}

/**
 * Scrub target (architecture §6.1): steps before `from` filled from the recording as completed,
 * the rest queued. LOAD it, then RESUME.
 */
export function fixtureState(fx: ReplayFixture, from: number, base: RunState): RunState {
  const estMs = (out: string, toolMs: number) => toolMs + ((out.match(/\S+\s*/g)?.length ?? 0) / 2) * 29;
  return {
    ...base,
    mode: 'replay',
    fixtureId: fx.id,
    goal: fx.goal,
    status: 'paused',
    planComplete: true,
    planUsage: fx.plan.usage,
    steps: fx.plan.steps.map((r, k) => {
      const step = newStep({ id: r.id, title: r.title, tool: r.tool, rationale: r.rationale });
      return k < from
        ? { ...step, status: 'completed', attempt: 1, output: r.output, usage: r.usage, elapsedMs: estMs(r.output, r.toolMs),
            toolCall: r.toolCall }
        : step;
    }),
    synthesis: newStep({ id: base.synthesis.id, title: base.synthesis.title, tool: 'synthesize', rationale: '' }),
    activeStartedAt: null,
    editingStepId: null,
  };
}

/** `scale` multiplies every delay: 1 = realistic, 0 = as fast as timers allow (tests). */
export function createReplayDriver(fixtures: Record<string, ReplayFixture>, scale = 1): Driver {
  const fixtureOf = (s: RunState) => {
    const fx = s.fixtureId ? fixtures[s.fixtureId] : undefined;
    if (!fx) throw new Error(`Unknown replay fixture "${s.fixtureId}"`);
    return fx;
  };

  async function play(item: AgentStep, rec: Recorded, s: RunState, emit: Emit, signal: AbortSignal) {
    const rand = rng(`${s.fixtureId}:${item.id}:${item.attempt}`);
    const between = (lo: number, hi: number) => (lo + rand() * (hi - lo)) * scale;

    // Resume in place only if what's on screen is still a prefix of the recording.
    const resume = item.status === 'paused' && rec.output.startsWith(item.output);
    emit({ type: 'STEP_START', stepId: item.id, fresh: !resume, at: Date.now() });

    const toolDone = resume && (rec.toolCall === null || item.toolCall?.result != null);
    if (rec.toolCall && !toolDone) {
      emit({ type: 'TOOL_START', stepId: item.id, query: rec.toolCall.query });
      await delay(rec.toolMs * scale, signal);
      emit({ type: 'TOOL_RESULT', stepId: item.id, result: rec.toolCall.result });
    }

    const tokens = rec.output.slice(resume ? item.output.length : 0).match(/\S+\s*|\s+/g) ?? [];
    for (let i = 0; i < tokens.length; ) {
      await delay(between(18, 40), signal);
      const n = 1 + Math.floor(rand() * 3);
      emit({ type: 'STEP_DELTA', stepId: item.id, text: tokens.slice(i, i + n).join('') });
      i += n;
    }
    emit({ type: 'STEP_DONE', stepId: item.id, usage: rec.usage, at: Date.now() });
  }

  return {
    async plan(s, emit, signal) {
      const fx = fixtureOf(s);
      const rand = rng(`${fx.id}:plan`);
      // continues from steps already shown, so a mid-plan pause resumes in place
      for (let i = s.steps.length; i < fx.plan.steps.length; i++) {
        await delay((250 + rand() * 200) * scale, signal);
        const { id, title, tool, rationale } = fx.plan.steps[i];
        emit({ type: 'PLAN_STEP', index: i, step: { id, title, tool, rationale } });
      }
      emit({ type: 'PLAN_DONE', usage: fx.plan.usage, at: Date.now() });
    },

    async runStep(step, s, emit, signal) {
      const rec = fixtureOf(s).plan.steps.find((r) => r.id === step.id);
      if (!rec) throw new Error(`No recording for step "${step.title}"`);
      await play(step, rec, s, emit, signal);
    },

    async synthesize(s, emit, signal) {
      const { output, usage } = fixtureOf(s).synthesis;
      await play(s.synthesis, { toolCall: null, toolMs: 0, output, usage }, s, emit, signal);
    },
  };
}
