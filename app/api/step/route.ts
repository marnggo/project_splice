import { streamText } from 'ai';
import { z } from 'zod';
import { clip, guard, model, providerOptions } from '@/lib/api';
import { ToolNameSchema } from '@/lib/run/types';

const BodySchema = z.object({
  kind: z.enum(['step', 'synthesis']),
  goal: z.string().trim().min(3).max(500),
  step: z
    .object({
      title: z.string().max(200),
      tool: ToolNameSchema,
      rationale: z.string().max(600),
      prompt: z.string().max(2000).nullable(),
    })
    .optional(),
  toolResult: z.string().max(8000).nullable().optional(),
  upstream: z.array(z.object({ title: z.string().max(200), output: z.string().max(20000) })).max(8),
});

const FORMAT = `Format: markdown using only ## headings, **bold**, *italic*, \`code\`, bullet or numbered lists, "- [ ]" checklists, simple tables, and > quotes. No links, images or HTML.`;

const STEP_SYSTEM = `You are an AI research agent executing one step of a plan. Write this step's findings: a bold one-sentence takeaway, then 2-5 bullets or a small table, 120-220 words.
Be specific and concrete. The tool result is web research notes with their sources: ground every figure in them and name the site for key facts, e.g. (penpot.app). If the notes say they are simulated or that the web had nothing useful, say the evidence is thin rather than inventing it.
${FORMAT}`;

const SYNTH_SYSTEM = `You are an AI research agent writing the final deliverable for the user's goal from the completed steps. Start with a "# " title, lead with the answer, then the supporting structure (sections, a table or checklist where it helps), and end with concrete next steps. 350-550 words.
${FORMAT}`;

export async function POST(req: Request) {
  const g = await guard(req, BodySchema);
  if ('response' in g) return g.response;
  const { kind, goal, step, toolResult, upstream } = g.body;
  if (kind === 'step' && !step) return Response.json({ error: 'bad_request', message: 'step is required' }, { status: 400 });

  // Inputs are clipped server-side; the client is never trusted with prompt size.
  const context = upstream.map((u, i) => `### Step ${i + 1}: ${u.title}\n${clip(u.output, 1500)}`).join('\n\n');
  const prompt =
    kind === 'step'
      ? [
          `Goal: ${goal}`,
          context && `Earlier steps:\n${context}`,
          `Current step: ${step!.title} (tool: ${step!.tool})`,
          step!.prompt ? `User instructions for this step: ${step!.prompt}` : `Why: ${step!.rationale}`,
          toolResult ? `Tool result:\n${clip(toolResult, 4000)}` : 'No tool call for this step; reason over the earlier steps.',
        ]
          .filter(Boolean)
          .join('\n\n')
      : `Goal: ${goal}\n\nCompleted steps:\n${context || '(none)'}`;

  const result = streamText({
    model: model(),
    providerOptions,
    system: kind === 'step' ? STEP_SYSTEM : SYNTH_SYSTEM,
    prompt,
    maxOutputTokens: kind === 'step' ? 600 : 1200,
    abortSignal: req.signal,
    onError: ({ error }) => console.error('[api/step]', error),
  });
  return result.toTextStreamResponse();
}
