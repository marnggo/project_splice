import { delay } from './run/runner.ts';
import type { ToolName } from './run/types.ts';

// Mock tools for Live mode (architecture.md §6.3). Results are canned; the step prompt says so.

export interface ToolEntry {
  keywords: string[];
  result: string;
}
export interface ToolFixtures {
  entries: ToolEntry[];
  fallback: string;
}

const words = (s: string) => new Set(s.toLowerCase().match(/[a-z0-9]+/g) ?? []);

/** The entry whose keywords best overlap the query; ties go to the earliest entry. */
export function matchTool(fx: ToolFixtures, query: string): string {
  const q = words(query);
  let best: ToolEntry | null = null;
  let bestScore = 0;
  for (const e of fx.entries) {
    const score = e.keywords.filter((k) => [...words(k)].every((w) => q.has(w))).length;
    if (score > bestScore) [best, bestScore] = [e, score];
  }
  return best?.result ?? fx.fallback;
}

/** Resolves after 600–1200 ms like a real tool; `synthesize` makes no call and returns null. */
export async function runTool(
  tool: ToolName,
  query: string,
  fixtures: Partial<Record<ToolName, ToolFixtures>>,
  signal: AbortSignal,
): Promise<string | null> {
  const fx = fixtures[tool];
  if (tool === 'synthesize' || !fx) return null;
  await delay(600 + Math.random() * 600, signal);
  return matchTool(fx, query);
}
