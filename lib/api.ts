import { anthropic } from '@ai-sdk/anthropic';
import type { z } from 'zod';
import { MODEL_ID } from '@/lib/llm';
import { clientKey, hitCount, rateLimit } from '@/lib/rate-limit';

// Shared plumbing for /api/plan and /api/step (architecture.md §7). Server-only: import from route handlers.

export const model = () => anthropic(MODEL_ID);

// Haiku 5.5: no thinking + low effort, so the first token arrives fast in a streaming demo.
export const providerOptions = { anthropic: { thinking: { type: 'disabled' as const }, effort: 'low' as const } };

export const liveAvailable = () => Boolean(process.env.ANTHROPIC_API_KEY);

// Live spends the site owner's API credit, so each visitor (IP) gets LIVE_RUNS_PER_IP new goals in
// total (claimRun), and LIVE_CALLS_PER_IP model calls a day (a run is ~14: plan,
// research and a write-up per step, synthesis; edits and "Continue live" draw on the same pool).
const DAY_MS = 24 * 60 * 60_000;
const RUNS_PER_IP = Number(process.env.LIVE_RUNS_PER_IP ?? 1);
const CALLS_PER_IP = Number(process.env.LIVE_CALLS_PER_IP ?? 30);
const hours = (sec: number) => Math.max(1, Math.round(sec / 3600));

const error = (status: number, code: string, message: string, headers?: HeadersInit) =>
  Response.json({ error: code, message }, { status, headers });

/** Rate limit → key check → body validation. Returns the parsed body or the error Response to send. */
export async function guard<T>(req: Request, schema: z.ZodType<T>): Promise<{ body: T } | { response: Response }> {
  const rl = rateLimit(clientKey(req));
  if (!rl.ok) {
    return {
      response: error(429, 'rate_limited', `Rate limit reached. Try again in ${rl.retryAfterSec}s.`, {
        'Retry-After': String(rl.retryAfterSec),
      }),
    };
  }
  const daily = rateLimit(`day:${clientKey(req)}`, CALLS_PER_IP, DAY_MS);
  if (!daily.ok) {
    return {
      response: error(429, 'daily_limit', `This demo's live allowance for today is used up. Try again in about ${hours(daily.retryAfterSec)}h, or keep exploring the recorded runs.`, {
        'Retry-After': String(daily.retryAfterSec),
      }),
    };
  }
  if (!liveAvailable()) {
    return { response: error(503, 'live_unavailable', 'Live mode isn’t configured on this server (no ANTHROPIC_API_KEY).') };
  }
  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return { response: error(400, 'bad_request', 'Body must be JSON.') };
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) return { response: error(400, 'bad_request', parsed.error.issues[0]?.message ?? 'Invalid body.') };
  return { body: parsed.data };
}

export const clip = (s: string, max: number) => (s.length > max ? `${s.slice(0, max)}…` : s);

// Splice is a work in progress: each visitor (IP) gets LIVE_RUNS_PER_IP new goals ever, not per day.
// With Vercel KV / Upstash env vars the count is durable and shared across instances; without them it
// falls back to per-process memory, which resets on cold starts (see rate-limit.ts).
const KV_URL = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL;
const KV_TOKEN = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN;

/** One Redis command over the KV REST API; undefined when KV isn't configured or is down. */
async function kv(command: string[]): Promise<unknown> {
  if (!KV_URL || !KV_TOKEN) return undefined;
  try {
    const res = await fetch(KV_URL, { method: 'POST', headers: { Authorization: `Bearer ${KV_TOKEN}` }, body: JSON.stringify(command) });
    if (res.ok) return (await res.json()).result;
  } catch {}
  return undefined; // KV down: fall back to memory rather than blocking every visitor
}

async function runsUsed(key: string): Promise<number> {
  const n = await kv(['INCR', key]);
  if (n !== undefined) return Number(n);
  const r = rateLimit(key, RUNS_PER_IP, Infinity);
  return r.ok ? RUNS_PER_IP - r.remaining : RUNS_PER_IP + 1;
}

/** How many live prompts this visitor still has, without spending one. */
export async function promptsLeft(req: Request): Promise<number> {
  const key = `run:${clientKey(req)}`;
  const n = await kv(['GET', key]);
  const used = n === undefined ? hitCount(key, Infinity) : Number(n ?? 0); // a missing key is null: none used
  return Math.max(0, RUNS_PER_IP - used);
}

/** A new goal (not a re-plan after an edit) uses one of the visitor's live prompts. */
export async function claimRun(req: Request): Promise<Response | null> {
  if ((await runsUsed(`run:${clientKey(req)}`)) <= RUNS_PER_IP) return null;
  return error(
    429,
    'run_limit',
    "You've used up all of your prompts, but the recorded runs are still here for you to explore as much as you like.",
  );
}
