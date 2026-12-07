// shortcut: per-process memory, resets on cold start and isn't shared across instances; move to
// Upstash/KV if this is deployed to more than one instance.

const hits = new Map<string, number[]>();
const MAX_KEYS = 10_000; // bound memory if someone sprays spoofed IPs

export type RateResult = { ok: true; remaining: number } | { ok: false; retryAfterSec: number };

/** Sliding window: at most `limit` hits per `windowMs` per key. */
export function rateLimit(key: string, limit = 60, windowMs = 10 * 60_000, now = Date.now()): RateResult {
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= limit) {
    hits.set(key, recent);
    return { ok: false, retryAfterSec: Math.ceil((recent[0] + windowMs - now) / 1000) };
  }
  recent.push(now);
  hits.delete(key); // re-insert so Map order is least-recently-used first
  hits.set(key, recent);
  if (hits.size > MAX_KEYS) hits.delete(hits.keys().next().value!);
  return { ok: true, remaining: limit - recent.length };
}

/** Hits in the window for `key`, without recording one. */
export const hitCount = (key: string, windowMs: number, now = Date.now()) =>
  (hits.get(key) ?? []).filter((t) => now - t < windowMs).length;

/** First hop of x-forwarded-for. Spoofable unless a trusted proxy (e.g. Vercel) sets it. */
export const clientKey = (req: Request) =>
  req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || req.headers.get('x-real-ip') || 'local';
