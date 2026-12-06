'use client';

import { motion } from 'framer-motion';
import { spring } from '@/components/StepCard';
import { Pixel, type PixelName } from '@/components/ui';
import type { AgentRunner } from '@/hooks/useAgentRunner';
import { useModGlyph } from '@/hooks/useHotkeys';
import { cn } from '@/lib/cn';
import { allItems } from '@/lib/run/reducer';
import { SITE } from '@/lib/site';
import type { Mode, RunState } from '@/lib/run/types';

function ModeSwitch({ mode, onChange }: { mode: Mode; onChange: (m: Mode) => void }) {
  return (
    <div role="radiogroup" aria-label="Run mode" className="flex rounded-full bg-face p-1">
      {(['replay', 'live'] as const).map((m) => (
        <button
          key={m}
          role="radio"
          aria-checked={mode === m}
          onClick={() => onChange(m)}
          title={m === 'replay' ? 'Replay a recorded run (L)' : 'Run your own goal with a real model (L)'}
          className={cn(
            'label relative inline-flex h-7 flex-1 items-center justify-center gap-2 rounded-full px-5 transition-colors lg:h-6 lg:w-[82px] lg:flex-none lg:px-0',
            mode === m ? 'text-ink' : 'text-face-muted hover:text-face-fg',
          )}
        >
          {mode === m && (
            // The thumb slides to whichever side is picked.
            <motion.span layoutId="mode-thumb" aria-hidden className="absolute inset-0 rounded-full bg-card" transition={spring} />
          )}
          {m === 'live' && (
            <span
              aria-hidden
              className={cn('relative z-10 size-1.5 rounded-full', mode === 'live' ? 'bg-red motion-safe:animate-pulse' : 'bg-current')}
            />
          )}
          <span className="relative z-10">{m}</span>
        </button>
      ))}
    </div>
  );
}

/** The one thing to do next, which depends on where the run is. */
function primaryOf(s: RunState, r: AgentRunner): { label: string; icon: PixelName; run: () => void; red: boolean } | null {
  switch (s.status) {
    case 'planning':
    case 'running':
      return { label: 'Pause', icon: 'pause', run: r.togglePause, red: false };
    case 'paused':
      return allItems(s).some((i) => i.status === 'stale')
        ? { label: 'Re-run', icon: 'play', run: r.togglePause, red: true }
        : { label: 'Resume', icon: 'play', run: r.togglePause, red: true };
    case 'error':
      return { label: 'Retry', icon: 'play', run: r.togglePause, red: true };
    case 'completed':
      return s.mode === 'replay'
        ? { label: 'Restart', icon: 'rewind', run: r.restart, red: false }
        : { label: 'New goal', icon: 'arrow', run: r.newGoal, red: false };
    case 'idle':
      return null;
  }
}

const pill = 'label inline-flex h-8 items-center justify-center rounded-full px-5 transition-colors disabled:opacity-40';
const outline = cn(pill, 'border border-ink hover:bg-ink hover:text-bg');

export function Hud({ runner, onPalette }: { runner: AgentRunner; onPalette: () => void }) {
  const { state } = runner;
  const mod = useModGlyph();
  const primary = primaryOf(state, runner);
  const editing = state.editingStepId !== null;
  const primaryTitle = primary && (primary.run === runner.togglePause ? `${primary.label} (Space)` : primary.label);

  return (
    <header className="sticky top-0 z-30 bg-bg">
      <div className="mx-auto flex max-w-[80rem] flex-wrap items-center gap-x-6 gap-y-4 px-4 pt-3 lg:h-16 lg:flex-nowrap lg:px-8 lg:pt-0">
        <div className="flex items-center gap-3">
          <Pixel name="logo" className="size-4 lg:size-5" />
          <span className="label text-[12px] tracking-[0.1em]">{SITE.name}</span>
        </div>
        <div className="order-last w-full lg:order-none lg:ml-[9.5rem] lg:w-auto">
          <ModeSwitch mode={state.mode} onChange={runner.setMode} />
        </div>
        <div className="ml-auto flex items-center gap-2">
          {primary && (
            <>
              <button
                onClick={primary.run}
                disabled={editing}
                title={primaryTitle ?? undefined}
                className={cn(pill, 'hidden lg:inline-flex', primary.red ? 'bg-red text-white hover:brightness-110' : 'bg-face text-face-fg hover:opacity-85')}
              >
                <motion.span key={primary.label} initial={{ opacity: 0, y: 5 }} animate={{ opacity: 1, y: 0 }} transition={spring}>
                  {primary.label}
                </motion.span>
              </button>
              <button
                onClick={primary.run}
                disabled={editing}
                aria-label={primary.label}
                className={cn('grid size-9 place-items-center rounded-full disabled:opacity-40 lg:hidden', primary.red ? 'bg-red text-white' : 'bg-face text-face-fg')}
              >
                <motion.span key={primary.icon} initial={{ scale: 0.4, rotate: -90 }} animate={{ scale: 1, rotate: 0 }} transition={spring}>
                  <Pixel name={primary.icon} className="size-3.5" />
                </motion.span>
              </button>
            </>
          )}
          <button
            // Firefox restores a button's last disabled state on reload, which breaks hydration; autocomplete=off opts out.
            {...({ autoComplete: 'off' } as object)}
            onClick={runner.share}
            disabled={!state.goal}
            title={`Copy share link (${mod === '⌘' ? '⌘' : 'Ctrl+'}S)`}
            className={cn(outline, 'hidden lg:inline-flex')}
          >
            Share
          </button>
          <button onClick={onPalette} aria-label="Open command palette" className={cn(outline, 'hidden px-4 lg:inline-flex')}>
            {mod === '⌘' ? '⌘' : 'Ctrl'} K
          </button>
          <button
            onClick={onPalette}
            aria-label="Open command palette"
            className="grid size-9 place-items-center rounded-full border border-ink hover:bg-ink hover:text-bg lg:hidden"
          >
            <Pixel name="dots" className="size-3.5" />
          </button>
        </div>
      </div>
      <div className="mx-auto max-w-[80rem] px-4 pt-3 lg:px-8 lg:pt-0">
        <div className="h-px bg-ink" />
      </div>
    </header>
  );
}
