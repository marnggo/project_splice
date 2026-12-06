import LZString from 'lz-string';
import { RunStateSchema, type AgentStep, type RunState } from './run/types.ts';

// Share URL (architecture.md §8). Lives in the hash, so it never reaches a server or its logs.

const KEY = 'r=';
const frozen = (i: AgentStep): AgentStep => (i.status === 'running' ? { ...i, status: 'paused' } : i);

/** Hash payload for a run: transient fields reset, anything in flight frozen as paused. */
export function encodeRun(s: RunState): string {
  const snapshot: RunState = {
    ...s,
    status: s.status === 'planning' || s.status === 'running' ? 'paused' : s.status,
    steps: s.steps.map(frozen),
    synthesis: frozen(s.synthesis),
    epoch: 0,
    activeStartedAt: null,
    selectedStepId: null,
    editingStepId: null,
  };
  return KEY + LZString.compressToEncodedURIComponent(JSON.stringify(snapshot));
}

/** Parses `#r=…`. Untrusted input: returns null unless it decompresses, parses and validates. */
export function decodeRun(hash: string): RunState | null {
  const raw = hash.replace(/^#/, '');
  if (!raw.startsWith(KEY)) return null;
  try {
    const json = LZString.decompressFromEncodedURIComponent(raw.slice(KEY.length));
    if (!json) return null;
    const parsed = RunStateSchema.safeParse(JSON.parse(json));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
