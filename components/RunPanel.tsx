'use client';

import { motion } from 'framer-motion';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Kbd, Pixel } from '@/components/ui';
import { REPLAY_FIXTURES, REPLAY_ORDER } from '@/fixtures';
import type { AgentRunner } from '@/hooks/useAgentRunner';
import { useElapsed } from '@/hooks/useElapsed';
import { useModGlyph } from '@/hooks/useHotkeys';
import { cn } from '@/lib/cn';
import { estimateCost } from '@/lib/llm';
import { activeItem, allItems } from '@/lib/run/reducer';
import { SYNTHESIS_ID, type RunState } from '@/lib/run/types';

const int = new Intl.NumberFormat('en-US');
const ease = [0.2, 0, 0, 1] as const;

type Tone = 'red' | 'amber' | 'muted' | 'fg';
const toneColor: Record<Tone, string> = {
  red: 'var(--red)',
  amber: 'var(--amber)',
  muted: 'var(--face-muted)',
  fg: 'var(--face-fg)',
};
const toneText: Record<Tone, string> = {
  red: 'text-[var(--face-red)]',
  amber: 'text-[var(--face-amber)]',
  muted: 'text-face-muted',
  fg: 'text-face-fg',
};

/** Total elapsed time, tokens and estimated cost of the whole run. */
function useMeter(s: RunState) {
  const items = allItems(s);
  const active = activeItem(s);
  const banked = items.reduce((n, i) => n + i.elapsedMs, 0);
  const activeMs = useElapsed(active?.elapsedMs ?? 0, s.activeStartedAt, active?.status === 'running');
  const input = s.planUsage.inputTokens + items.reduce((n, i) => n + i.usage.inputTokens, 0);
  const output = s.planUsage.outputTokens + items.reduce((n, i) => n + i.usage.outputTokens, 0);
  const searches = items.reduce((n, i) => n + (i.usage.searches ?? 0), 0);
  return { ms: banked - (active?.elapsedMs ?? 0) + activeMs, tokens: input + output, cost: estimateCost(input, output, searches) };
}

/** One word for where the run is, and the color that says it. */
function runState(s: RunState): { label: string; tone: Tone } {
  const stale = allItems(s).some((i) => i.status === 'stale');
  switch (s.status) {
    case 'idle':
      return { label: 'Ready', tone: 'muted' };
    case 'planning':
      return { label: 'Planning', tone: 'red' };
    case 'running':
      if (activeItem(s)?.id === SYNTHESIS_ID) return { label: 'Writing up', tone: 'red' };
      return (activeItem(s)?.attempt ?? 0) > 1 ? { label: 'Regenerating', tone: 'red' } : { label: 'Running', tone: 'red' };
    case 'paused':
      return stale ? { label: 'Stale', tone: 'muted' } : { label: 'Paused', tone: 'amber' };
    case 'completed':
      return { label: 'Complete', tone: 'fg' };
    case 'error':
      return { label: 'Failed', tone: 'red' };
  }
}

const doneCount = (s: RunState) => s.steps.filter((i) => i.status === 'completed').length;
/** Steps done, or "Final write-up" once every step is done but the synthesis isn't: "6 / 6" alone reads as finished. */
const countLabel = (s: RunState) =>
  s.status !== 'completed' && s.planComplete && s.steps.length > 0 && doneCount(s) === s.steps.length
    ? 'Final write-up'
    : `${doneCount(s)} / ${s.steps.length}`;
const progressOf = (s: RunState) => (s.status === 'completed' ? 1 : s.steps.length ? doneCount(s) / s.steps.length : 0);
const seconds = (ms: number) => (ms / 1000).toFixed(1);

/** What pressing the clock does: the same pause/resume Space does, when there's something to pause or resume. */
function clockAction(s: RunState): string | null {
  if (s.editingStepId) return null;
  if (s.status === 'planning' || s.status === 'running') return 'Pause';
  if (s.status === 'paused') return 'Resume';
  if (s.status === 'error') return 'Retry';
  return null;
}

/** A ring that breaks off the clock's edge once per change of state, in that state's color. */
function Ripple({ id, tone, className }: { id: string; tone: Tone; className: string }) {
  return (
    <motion.span
      key={id}
      aria-hidden
      className={cn('pointer-events-none absolute inset-0 border-2', className)}
      style={{ borderColor: toneColor[tone] }}
      initial={{ scale: 1, opacity: 0.7 }}
      animate={{ scale: 1.12, opacity: 0 }}
      transition={{ duration: 0.8, ease }}
    />
  );
}

/** Desktop: the round clock. Elapsed time in the middle, plan progress on the ring. Pressing it pauses or resumes. */
function Clock({ s, ms, onToggle }: { s: RunState; ms: number; onToggle: () => void }) {
  const { label, tone } = runState(s);
  const p = progressOf(s);
  const t = seconds(ms);
  const action = clockAction(s);
  return (
    <div className="relative mx-auto hidden w-full max-w-[300px] lg:block">
    <Ripple id={label} tone={tone} className="rounded-full" />
    <button
      type="button"
      onClick={onToggle}
      disabled={!action}
      title={action ? `${action} (Space)` : undefined}
      aria-label={`${label}, ${t} seconds elapsed${action ? `. ${action}` : ''}`}
      className="press-soft group on-ink relative grid aspect-square w-full place-items-center overflow-hidden rounded-full bg-face enabled:cursor-pointer"
    >
      <svg aria-hidden viewBox="0 0 300 300" className="absolute inset-0 size-full -rotate-90">
        <circle cx="150" cy="150" r="133" fill="none" stroke="var(--face-track)" strokeWidth="6" />
        <motion.circle
          cx="150"
          cy="150"
          r="133"
          fill="none"
          stroke={toneColor[tone]}
          strokeWidth="6"
          strokeLinecap="round"
          initial={false}
          animate={{ pathLength: p, opacity: p > 0 ? 1 : 0 }}
          transition={{ duration: 0.7, ease }}
        />
      </svg>
      <div aria-hidden className="relative flex flex-col items-center">
        <span className={cn('label tracking-[0.1em]', toneText[tone])}>{label}</span>
        <span className={cn('mt-3 font-dot font-black leading-none tabular-nums', t.length > 4 ? 'text-[72px]' : 'text-[96px]', s.status === 'idle' ? 'text-face-muted' : 'text-face-fg')}>
          {t}
        </span>
        <span className="label mt-3 grid tracking-[0.1em] text-face-muted">
          <span className={cn('col-start-1 row-start-1 transition-opacity', action && 'group-hover:opacity-0')}>Seconds</span>
          {action && (
            <span className="col-start-1 row-start-1 flex items-center justify-center gap-1.5 text-face-fg opacity-0 transition-opacity group-hover:opacity-100">
              <Pixel name={action === 'Pause' ? 'pause' : 'play'} className="size-2.5" />
              {action}
            </span>
          )}
        </span>
      </div>
    </button>
    </div>
  );
}

/** Mobile: the same clock as a pill, with progress traced around its edge. */
function PillTimer({ s, ms, onToggle }: { s: RunState; ms: number; onToggle: () => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  const [w, setW] = useState(343);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.offsetWidth)); // border box: the ring spans the padding too
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const { label, tone } = runState(s);
  const p = progressOf(s);
  const action = clockAction(s);
  return (
    <div className="relative lg:hidden">
    <Ripple id={label} tone={tone} className="rounded-full" />
    <button
      ref={ref}
      type="button"
      onClick={onToggle}
      disabled={!action}
      aria-label={`${label}, ${seconds(ms)} seconds elapsed, ${doneCount(s)} of ${s.steps.length} steps done${action ? `. ${action}` : ''}`}
      className="press-soft on-ink relative flex h-24 w-full items-center gap-4 rounded-full bg-face px-10 text-left"
    >
      {w > 100 && (
        <svg aria-hidden viewBox={`0 0 ${w} 96`} className="absolute inset-0 size-full">
          <rect x="7" y="7" width={w - 14} height="82" rx="41" fill="none" stroke="var(--face-track)" strokeWidth="6" />
          {/* plain rect: framer treats x/y on motion SVG as transforms */}
          <rect
            x="7" y="7" width={w - 14} height="82" rx="41"
            fill="none" stroke={toneColor[tone]} strokeWidth="6" strokeLinecap="round"
            pathLength={1} strokeDasharray={`${p} 1`} opacity={p > 0 ? 1 : 0}
            className="motion-safe:transition-[stroke-dasharray] motion-safe:duration-700 motion-safe:ease-[cubic-bezier(.2,0,0,1)]"
          />
        </svg>
      )}
      <span aria-hidden className="relative font-dot text-[52px] font-black leading-none tabular-nums text-face-fg">{seconds(ms)}</span>
      <span aria-hidden className="label relative text-[10px] tracking-[0.1em] text-face-muted">Seconds</span>
      <span aria-hidden className={cn('label relative ml-auto', toneText[tone])}>
        {countLabel(s)}
      </span>
    </button>
    </div>
  );
}

function Tiles({ tokens, cost }: { tokens: number; cost: number }) {
  return (
    <dl className="grid grid-cols-2 gap-2.5">
      {[
        ['Tokens', int.format(tokens)],
        ['Est. cost', `$${cost.toFixed(4)}`],
      ].map(([k, v]) => (
        <div key={k} className="relative overflow-hidden rounded-[24px] bg-tile px-5 py-4 lg:rounded-[28px] lg:px-6 lg:py-5" title={k === 'Est. cost' ? 'Estimated from token counts at the model’s list price' : undefined}>
          <dt className="label text-muted">{k}</dt>
          <dd className="mt-2 font-dot text-[24px] font-extrabold leading-none tabular-nums lg:text-[30px]">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function Plan({ s, onPick }: { s: RunState; onPick: (id: string) => void }) {
  return (
    <div className="relative hidden overflow-hidden rounded-[28px] bg-tile px-6 py-5 lg:block">
      <div className="flex items-baseline justify-between">
        <span className="label text-muted">Plan</span>
        <span className="label">{countLabel(s)}</span>
      </div>
      <ol aria-label="Plan progress" className="relative mt-5 flex gap-1.5">
        {s.steps.map((step, i) => (
          <li key={step.id} className="flex flex-1">
            {/* tall hit area, short bar: the bar grows toward the pointer */}
            <button
              type="button"
              onClick={() => onPick(step.id)}
              aria-label={`Go to step ${i + 1}: ${step.status}`}
              title={step.title}
              className="group/bar -my-2 flex h-7 flex-1 items-center"
            >
              <span
                className={cn(
                  'h-3 w-full rounded-full transition-[background-color,height] duration-200 group-hover/bar:h-[18px]',
                  s.selectedStepId === step.id && 'h-[18px]',
                  {
                    'bg-ink': step.status === 'completed',
                    'bg-red motion-safe:animate-pulse': step.status === 'running',
                    'bg-red': step.status === 'error',
                    'bg-amber': step.status === 'paused',
                    'border border-dashed border-muted': step.status === 'stale',
                    'bg-line': step.status === 'queued',
                    'border border-dashed border-line': step.status === 'streaming-plan',
                  },
                )}
              />
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}

function Keys() {
  const mod = useModGlyph();
  return (
    <section aria-label="Keyboard shortcuts" className="hidden lg:block">
      <h2 className="label text-muted">Keys</h2>
      <ul className="mt-3 space-y-2.5 text-[13px] text-muted">
        {[
          ['Space', 'Pause / resume'],
          ['↑ ↓', 'Select a step'],
          ['E', 'Edit the selected step'],
          [`${mod === '⌘' ? '⌘' : 'Ctrl'} K`, 'All commands'],
        ].map(([k, l]) => (
          <li key={k} className="flex items-center gap-2.5">
            <Kbd className="text-ink">{k}</Kbd>
            {l}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** What the highlighted run is doing right now, in one mono line. */
function activeMeta(s: RunState, ms: number) {
  const a = activeItem(s);
  const at = a ? (a.id === SYNTHESIS_ID ? 'synthesis' : `step ${s.steps.indexOf(a) + 1}`) : '';
  const stale = allItems(s).filter((i) => i.status === 'stale').length;
  switch (s.status) {
    case 'idle':
      return 'Ready';
    case 'planning':
      return 'Planning';
    case 'running':
      return `${s.mode === 'replay' ? 'Replaying' : 'Running'} · ${at}`;
    case 'paused':
      return stale ? `${stale} stale` : s.editingStepId ? 'Paused · editing' : `Paused${at ? ` · ${at}` : ''}`;
    case 'completed':
      return `Complete · ${seconds(ms)}s`;
    case 'error':
      return at ? `Failed at ${at}` : 'Failed';
  }
}

interface Entry {
  key: string;
  goal: string;
  meta: string;
  live: boolean;
  active: boolean;
  pick: (() => void) | null;
}

function RunList({
  runner,
  ms,
  searchRef,
  open,
  setOpen,
}: {
  runner: AgentRunner;
  ms: number;
  searchRef: React.RefObject<HTMLInputElement | null>;
  open: boolean;
  setOpen: (o: boolean) => void;
}) {
  const { state: s } = runner;
  const [query, setQuery] = useState('');
  // The user's own prompted runs, kept for the session and listed on both tabs next to the one demo.
  const [mine, setMine] = useState<Record<string, RunState>>({});
  useEffect(() => {
    if (s.mode === 'live' && s.goal && s.steps.length) setMine((m) => ({ ...m, [s.goal]: s }));
  }, [s]);
  const own: Entry[] = Object.values(mine).map((r) => {
    const active = s.mode === 'live' && s.goal === r.goal;
    return {
      key: `own:${r.goal}`,
      goal: r.goal,
      meta: active ? activeMeta(s, ms) : `${r.steps.length} steps · yours`,
      live: true,
      active,
      pick: active ? null : () => runner.load(r),
    };
  });
  const ownActive = own.some((e) => e.active);
  const entries: Entry[] = [
    // A fresh live run that hasn't planned a step yet.
    ...(s.mode === 'live' && s.goal && !ownActive
      ? [{ key: 'live', goal: s.goal, meta: activeMeta(s, ms), live: true, active: true, pick: null }]
      : []),
    ...own,
    ...REPLAY_ORDER.slice(0, 1).map((f) => {
      const active = s.mode === 'replay' && s.fixtureId === f.id;
      return {
        key: f.id,
        goal: f.goal,
        meta: active ? activeMeta(s, ms) : `${REPLAY_FIXTURES[f.id].plan.steps.length} steps · recorded`,
        live: false,
        active,
        pick: active ? null : () => runner.startReplay(f.id),
      };
    }),
  ];
  const q = query.trim().toLowerCase();
  const shown = entries.filter((e) => !q || e.goal.toLowerCase().includes(q));
  const current = entries.find((e) => e.active);
  const tone = runState(s).tone;

  return (
    <section aria-label="Runs" className="flex min-h-0 flex-col lg:flex-1">
      {/* mobile: the current run, and a way into the full list */}
      <div className="flex gap-2 lg:hidden">
        <button
          type="button"
          aria-label="Search runs"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="grid size-11 shrink-0 place-items-center rounded-full bg-tile hover:bg-card"
        >
          <Pixel name="search" className="size-3.5" />
        </button>
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="flex h-11 min-w-0 flex-1 items-center gap-2.5 rounded-full bg-tile px-5 text-left hover:bg-card"
        >
          <span aria-hidden className="size-1.5 shrink-0 rounded-full" style={{ background: toneColor[tone === 'fg' ? 'muted' : tone] }} />
          <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{current?.goal ?? 'Pick a run'}</span>
          <span className="label text-[10px] text-muted">{entries.length}</span>
          <Pixel name="chevron" className={cn('size-2.5 text-muted transition-transform', open && 'rotate-180')} />
        </button>
      </div>

      <div className={cn('mt-3 min-h-0 flex-col lg:mt-0 lg:flex lg:flex-1', open ? 'flex' : 'hidden')}>
        <div className="hidden items-baseline justify-between lg:flex">
          <h2 className="label text-muted">Runs</h2>
          <span className="label text-muted">{entries.length}</span>
        </div>
        <label className="mt-3 flex h-12 shrink-0 items-center gap-3 rounded-full bg-tile pl-5 pr-3.5 text-muted focus-within:bg-card focus-within:shadow-[0_0_0_1.5px_var(--ink)]">
          <Pixel name="search" className="size-4" />
          <span className="sr-only">Search runs</span>
          <input
            ref={searchRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== 'Escape') return;
              e.stopPropagation(); // keep Esc here instead of clearing the step selection
              if (query) setQuery('');
              else e.currentTarget.blur();
            }}
            placeholder="Search runs"
            className="h-full min-w-0 flex-1 bg-transparent text-[15px] text-ink outline-none placeholder:text-muted [&::-webkit-search-cancel-button]:hidden"
          />
          <Kbd className="hidden lg:inline-grid">/</Kbd>
        </label>

        <ul className="fade-bottom mt-3 max-h-[50vh] min-h-0 space-y-1 overflow-y-auto pb-14 lg:max-h-none lg:min-h-[13rem] lg:flex-1">
          {shown.length === 0 && <li className="px-4 py-6 text-[13px] text-muted">No runs match “{query.trim()}”.</li>}
          {shown.map((e) => (
            <li key={e.key}>
              <button
                type="button"
                aria-current={e.active || undefined}
                disabled={!e.pick}
                onClick={() => {
                  e.pick?.();
                  setOpen(false);
                }}
                title={e.goal}
                className={cn(
                  'grid w-full grid-cols-[6px_minmax(0,1fr)] items-center gap-x-3 gap-y-1 rounded-[18px] px-4 py-2.5 text-left transition-colors',
                  e.active ? 'bg-tile' : 'hover:bg-tile/70',
                )}
              >
                <span
                  aria-hidden
                  className="size-1.5 rounded-full"
                  style={{ background: e.active ? toneColor[tone === 'fg' ? 'muted' : tone] : 'var(--faint)' }}
                />
                <span className={cn('truncate text-[14px]', e.active ? 'font-medium text-ink' : 'text-sub')}>{e.goal}</span>
                <span
                  className={cn(
                    'label col-start-2 text-[10px] tracking-[0.06em]',
                    e.active && (tone === 'red' ? 'text-red-text' : tone === 'amber' ? 'text-amber-text' : 'text-ink'),
                    !e.active && 'text-muted',
                  )}
                >
                  {e.live && <span aria-hidden className="mr-1.5 inline-block size-1.5 rounded-full bg-red align-[1px]" />}
                  {e.live && 'Live · '}
                  {e.meta}
                </span>
              </button>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-[12px] leading-snug text-muted">
          The recorded run is a demo. To try your own prompts for real, use the Live toggle and enter a goal.
        </p>
      </div>
    </section>
  );
}

/** Left column: clock, meter, plan, keys and the runs list. On mobile it collapses to a pill and two tiles. */
export function RunPanel({
  runner,
  searchRef,
  listOpen,
  setListOpen,
}: {
  runner: AgentRunner;
  searchRef: React.RefObject<HTMLInputElement | null>;
  listOpen: boolean;
  setListOpen: (o: boolean) => void;
}) {
  const s = runner.state;
  const { ms, tokens, cost } = useMeter(s);
  const started = s.steps.length > 0 || s.status === 'planning';
  return (
    <aside className="flex flex-col gap-3 pt-4 lg:sticky lg:top-16 lg:h-[calc(100dvh-4rem)] lg:gap-2.5 lg:overflow-y-auto lg:pb-6 lg:pt-8 no-scrollbar">
      <RunList runner={runner} ms={ms} searchRef={searchRef} open={listOpen} setOpen={setListOpen} />
      <div className="flex flex-col gap-2.5 lg:-order-1">
        <Clock s={s} ms={ms} onToggle={runner.togglePause} />
        <PillTimer s={s} ms={ms} onToggle={runner.togglePause} />
        {started && (
          <div className="mt-0 flex flex-col gap-2.5 lg:mt-6">
            <Tiles tokens={tokens} cost={cost} />
            <Plan s={s} onPick={runner.select} />
          </div>
        )}
        <div className="mt-9 hidden lg:block">
          <Keys />
        </div>
        <div className="hidden h-6 lg:block" />
      </div>
    </aside>
  );
}
