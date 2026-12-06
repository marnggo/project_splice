import { anthropic } from '@ai-sdk/anthropic';
import { generateText } from 'ai';
import { z } from 'zod';
import { clip, guard, model, providerOptions } from '@/lib/api';

// Real research for Live steps (architecture.md §6.3): Anthropic's server-side web search,
// plus one page fetch for read_page. Returns compact notes the step prompt can cite as [n].

const BodySchema = z.object({
  tool: z.enum(['web_search', 'read_page']),
  query: z.string().trim().min(3).max(300),
  goal: z.string().trim().min(3).max(500),
});

const SYSTEM = `You are the research tool of an AI agent. Use web search to find current, specific facts for the research task. For a "read" task, search first, then fetch the single most relevant result URL.
Then output research notes only: 4-8 bullets of concrete facts (names, prices, dates, numbers), each ending with its source site in parentheses, like (penpot.app). No introduction, no narration of your searches, no conclusion, under 220 words.
If the web has nothing useful, say so in one bullet.`;

export async function POST(req: Request) {
  const g = await guard(req, BodySchema);
  if ('response' in g) return g.response;
  const { tool, query, goal } = g.body;

  try {
    const result = await generateText({
      model: model(),
      providerOptions,
      tools: {
        // Billed per search on top of tokens, so cap it: 2 for a search step, 1 (+1 fetch) for a read step.
        web_search: anthropic.tools.webSearch_20250305({ maxUses: tool === 'read_page' ? 1 : 2 }),
        ...(tool === 'read_page' ? { web_fetch: anthropic.tools.webFetch_20250910({ maxUses: 1 }) } : {}),
      },
      system: SYSTEM,
      prompt: `Goal: ${goal}\nResearch task (${tool === 'read_page' ? 'read' : 'search'}): ${query}`,
      maxOutputTokens: 700,
      abortSignal: req.signal,
    });

    // Distinct URL sources in first-seen order; the notes' [n] refer to this list.
    const sources: { title: string; url: string }[] = [];
    for (const s of result.sources) {
      if (s.sourceType === 'url' && sources.length < 8 && !sources.some((x) => x.url === s.url)) sources.push({ title: s.title || s.url, url: s.url });
    }
    const searches = result.content.filter((p) => p.type === 'tool-call' && p.toolName === 'web_search').length;
    const list = sources.map((s) => `- ${s.title} (${s.url})`).join('\n');
    // Keep only what the model wrote after its last tool call: earlier text is narration ("I'll open the page…").
    const lastTool = result.content.findLastIndex((p) => p.type === 'tool-call' || p.type === 'tool-result');
    const notes = result.content.slice(lastTool + 1).flatMap((p) => (p.type === 'text' ? [p.text] : [])).join('').trim() || result.text.trim();

    return Response.json({
      result: clip(`${notes}${list ? `\n\nSources:\n${list}` : ''}`, 4000),
      sources,
      usage: { inputTokens: result.usage.inputTokens ?? 0, outputTokens: result.usage.outputTokens ?? 0, searches },
    });
  } catch (error) {
    if (req.signal.aborted) return new Response(null, { status: 499 });
    console.error('[api/research]', error);
    // The driver falls back to canned results on any non-2xx, so the run keeps going.
    return Response.json({ error: 'research_failed', message: 'Web research is unavailable right now.' }, { status: 502 });
  }
}
