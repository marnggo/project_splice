import { anthropic } from '@ai-sdk/anthropic';
import type { z } from 'zod';
import { MODEL_ID } from '@/lib/llm';
import { clientKey, rateLimit } from '@/lib/rate-limit';

// Shared plumbing for /api/plan and /api/step (architecture.md §7). Server-only: import from route handlers.

export const model = () => anthropic(MODEL_ID);

// Haiku 5.5: no thinking + low effort, so the first token arrives fast in a streaming demo.
export const providerOptions = { anthropic: { thinking: { type: 'disabled' as const }, effort: 'low' as const } };

export const liveAvailable = () => Boolean(process.env.ANTHROPIC_API_KEY);

// Live spends the site owner's API credit, so each visitor (IP) gets a small daily allowance:
// LIVE_RUNS_PER_IP new goals, and LIVE_CALLS_PER_IP model calls in all (a run is ~14: plan,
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

/** A new goal (not a re-plan after an edit) uses one of the visitor's daily live runs. */
export function claimRun(req: Request): Response | null {
  const r = rateLimit(`run:${clientKey(req)}`, RUNS_PER_IP, DAY_MS);
  if (r.ok) return null;
  return error(
    429,
    'run_limit',
    `You've used this demo's ${RUNS_PER_IP === 1 ? 'one live run' : `${RUNS_PER_IP} live runs`} for today. Try again in about ${hours(r.retryAfterSec)}h, or keep exploring the recorded runs.`,
    { 'Retry-After': String(r.retryAfterSec) },
  );
}
