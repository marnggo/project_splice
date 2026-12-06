import { parsePartialJson } from 'ai';
import { approxTokens } from '../../llm.ts';
import { runTool, type ToolFixtures } from '../../tools.ts';
import type { Driver } from '../runner.ts';
import { SYNTHESIS_ID, ToolNameSchema, type AgentStep, type Emit, type RunState, type ToolName, type Usage } from '../types.ts';

// Real model streaming through /api/plan, /api/research and /api/step (architecture.md §6.2-6.3).
// A paused step restarts fresh on resume: a token stream can't be resumed.

/** Carries the server's error code (live_unavailable, rate_limited, …) up to the UI. */
export class LiveError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

/** POST and yield decoded text chunks. Reader loop, not `for await` on the stream (older Safari lacks it). */
async function* post(path: string, body: unknown, signal: AbortSignal): AsyncGenerator<string> {
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok || !res.body) {
    const err = await res.json().catch(() => ({}));
    throw new LiveError(err.error ?? 'http_error', err.message ?? `Request failed (${res.status})`);
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      const text = decoder.decode(value, { stream: true });
      if (text) yield text;
    }
  } finally {
    reader.releaseLock();
  }
}

const SYSTEM_OVERHEAD = 250; // rough tokens for the route's system prompt in the cost estimate

export function createLiveDriver(toolFixtures: Partial<Record<ToolName, ToolFixtures>>): Driver {
  async function stream(item: AgentStep, body: object, emit: Emit, signal: AbortSignal, extra?: Usage) {
    let out = '';
    for await (const chunk of post('/api/step', body, signal)) {
      out += chunk;
      emit({ type: 'STEP_DELTA', stepId: item.id, text: chunk });
    }
    if (!out.trim()) throw new LiveError('empty', `"${item.title}" came back empty`);
    const usage: Usage = {
      inputTokens: approxTokens(JSON.stringify(body)) + SYSTEM_OVERHEAD + (extra?.inputTokens ?? 0),
      outputTokens: approxTokens(out) + (extra?.outputTokens ?? 0),
      searches: extra?.searches ?? 0,
    };
    emit({ type: 'STEP_DONE', stepId: item.id, usage, at: Date.now() });
  }

  /** Real web research (architecture §6.3). Falls back to canned results so a tool outage never kills a run. */
  async function research(tool: ToolName, query: string, goal: string, signal: AbortSignal): Promise<{ result: string; usage?: Usage }> {
    try {
      const res = await fetch('/api/research', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ tool, query, goal }),
        signal,
      });
      if (res.ok) {
        const json = await res.json();
        if (typeof json.result === 'string' && json.result.trim()) return { result: json.result, usage: json.usage };
      }
    } catch (err) {
      if (signal.aborted) throw err; // a pause, not an outage
    }
    const canned = await runTool(tool, query, toolFixtures, signal);
    return { result: `Simulated results (live web search unavailable):\n${canned ?? ''}` };
  }

  const upstreamOf = (s: RunState, before: number) =>
    s.steps
      .slice(0, before)
      .filter((i) => i.status === 'completed')
      .map((i) => ({ title: i.title, output: i.output }));

  return {
    async plan(s, emit, signal) {
      const base = s.steps.length;
      const fixedSteps = s.steps.map(({ title, tool, rationale }) => ({ title, tool, rationale }));
      const body = { goal: s.goal, fixedSteps };
      let text = '';
      const sent: string[] = [];

      const emitSteps = (value: unknown) => {
        const steps = (value as { steps?: unknown[] } | undefined)?.steps;
        if (!Array.isArray(steps)) return;
        steps.forEach((raw, i) => {
          const r = raw as { title?: unknown; tool?: unknown; rationale?: unknown };
          const tool = ToolNameSchema.safeParse(r?.tool);
          if (typeof r?.title !== 'string' || !r.title || !tool.success) return; // still streaming in
          const step = { id: `p${base + i + 1}`, title: r.title, tool: tool.data, rationale: typeof r.rationale === 'string' ? r.rationale : '' };
          const key = JSON.stringify(step);
          if (sent[i] === key) return;
          sent[i] = key;
          emit({ type: 'PLAN_STEP', index: base + i, step });
        });
      };

      for await (const chunk of post('/api/plan', body, signal)) {
        text += chunk;
        emitSteps((await parsePartialJson(text)).value);
      }
      const final = await parsePartialJson(text);
      if (final.state !== 'successful-parse' && final.state !== 'repaired-parse') throw new LiveError('bad_plan', 'The planner returned an unreadable plan');
      emitSteps(final.value);
      if (base + sent.length === 0) throw new LiveError('bad_plan', 'The planner returned no steps');
      emit({
        type: 'PLAN_DONE',
        usage: { inputTokens: approxTokens(JSON.stringify(body)) + SYSTEM_OVERHEAD, outputTokens: approxTokens(text) },
        at: Date.now(),
      });
    },

    async runStep(step, s, emit, signal) {
      emit({ type: 'STEP_START', stepId: step.id, fresh: true, at: Date.now() });
      let toolResult: string | null = null;
      let researchUsage: Usage | undefined;
      if (step.tool !== 'synthesize') {
        const query = step.title;
        emit({ type: 'TOOL_START', stepId: step.id, query });
        // The user's step instructions steer the search too
        const r = await research(step.tool, (step.prompt ? `${query}. ${step.prompt}` : query).slice(0, 300), s.goal, signal);
        toolResult = r.result;
        researchUsage = r.usage;
        emit({ type: 'TOOL_RESULT', stepId: step.id, result: toolResult });
      }
      const at = s.steps.findIndex((i) => i.id === step.id);
      const { title, tool, rationale, prompt } = step;
      await stream(step, { kind: 'step', goal: s.goal, step: { title, tool, rationale, prompt }, toolResult, upstream: upstreamOf(s, at) }, emit, signal, researchUsage);
    },

    async synthesize(s, emit, signal) {
      emit({ type: 'STEP_START', stepId: SYNTHESIS_ID, fresh: true, at: Date.now() });
      await stream(s.synthesis, { kind: 'synthesis', goal: s.goal, upstream: upstreamOf(s, s.steps.length) }, emit, signal);
    },
  };
}
