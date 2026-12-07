import { Output, streamText } from 'ai';
import { z } from 'zod';
import { claimRun, guard, liveAvailable, model, promptsLeft, providerOptions } from '@/lib/api';
import { ToolNameSchema } from '@/lib/run/types';

const MAX_STEPS = 7;

/** What the model emits. Ids are assigned client-side so they never collide with fixed steps. */
const PlanSchema = z.object({
  steps: z
    .array(
      z.object({
        title: z.string().describe('Imperative, specific, under 70 characters'),
        tool: ToolNameSchema.describe('web_search: find facts; read_page: read one named page or document; synthesize: reason over earlier results'),
        rationale: z.string().describe('One sentence: why this step, what it unlocks'),
      }),
    )
    .min(1)
    .max(MAX_STEPS),
});

const BodySchema = z.object({
  goal: z.string().trim().min(3).max(500),
  fixedSteps: z
    .array(z.object({ title: z.string().max(200), tool: ToolNameSchema, rationale: z.string().max(600) }))
    .max(MAX_STEPS - 1)
    .default([]),
});

const SYSTEM = `You plan research for an AI agent. Break the user's goal into 4-6 concrete steps the agent runs in order.
Tools: web_search (search the web), read_page (read one specific page or document), synthesize (reason over earlier step results; no tool call).
Mix tools sensibly; end with one or two synthesize steps. Titles are imperative and specific to the goal, never generic.
If steps are already fixed, return only the steps that should come after them.`;

/** Lets the client check whether Live mode can run, and how many live prompts this visitor has left. */
export async function GET(req: Request) {
  return Response.json({ live: liveAvailable(), promptsLeft: await promptsLeft(req) });
}

export async function POST(req: Request) {
  const g = await guard(req, BodySchema);
  if ('response' in g) return g.response;
  const { goal, fixedSteps } = g.body;
  if (fixedSteps.length === 0) {
    const limited = await claimRun(req);
    if (limited) return limited;
  }

  const fixed = fixedSteps.length
    ? `\n\nAlready fixed, do not repeat:\n${fixedSteps.map((s, i) => `${i + 1}. [${s.tool}] ${s.title}`).join('\n')}`
    : '';

  const result = streamText({
    model: model(),
    providerOptions,
    output: Output.object({ schema: PlanSchema }),
    system: SYSTEM,
    prompt: `Goal: ${goal}${fixed}`,
    maxOutputTokens: 800,
    abortSignal: req.signal, // a client pause cancels generation upstream
    onError: ({ error }) => console.error('[api/plan]', error),
  });
  return result.toTextStreamResponse();
}
