// Model id + prices: the one home for both (architecture.md §7). Client-safe: no SDK imports.
// Claude Haiku 5.5 list price for prompts ≤100K tokens (all of ours), per claude-api skill, 2026-11-03.
export const MODEL_ID = 'claude-haiku-5-5';
export const PRICE_PER_MTOK = { input: 0.1, output: 0.5 } as const; // USD per million tokens

// shortcut: Anthropic web search list price as of this build ($10 per 1,000 searches); recheck if the meter matters for billing.
export const PRICE_PER_SEARCH = 0.01;

export const estimateCost = (inputTokens: number, outputTokens: number, searches = 0) =>
  (inputTokens * PRICE_PER_MTOK.input + outputTokens * PRICE_PER_MTOK.output) / 1_000_000 + searches * PRICE_PER_SEARCH;

/** ~4 chars per token; good enough for an "est." meter. */
export const approxTokens = (text: string) => Math.ceil(text.length / 4);
