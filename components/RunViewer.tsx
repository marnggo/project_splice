'use client';

import { MotionConfig } from 'framer-motion';
import { useRef, useState } from 'react';
import { CommandPalette, type PaletteCommand } from '@/components/CommandPalette';
import { Hud } from '@/components/Hud';
import { RunHeader } from '@/components/RunHeader';
import { RunPanel } from '@/components/RunPanel';
import { Timeline } from '@/components/Timeline';
import { Toast } from '@/components/Toast';
import { useAgentRunner } from '@/hooks/useAgentRunner';
import { useHotkeys, useModGlyph } from '@/hooks/useHotkeys';
import { cn } from '@/lib/cn';
import { SITE } from '@/lib/site';

/** Who made this, for anyone who lands here from a shared link. */
function Credits() {
  return (
    <div className="mx-auto flex w-full max-w-[80rem] items-center justify-between gap-4 px-4 pt-3 text-[13px] text-muted lg:px-8">
      <span>
        Designed and built by <span className="text-ink">{SITE.author}</span>
        {SITE.portfolioUrl && (
          <a href={SITE.portfolioUrl} target="_blank" rel="noreferrer" className="ml-4 underline-offset-4 hover:text-ink hover:underline">
            Portfolio ↗
          </a>
        )}
      </span>
      <a
        href={SITE.githubUrl}
        target="_blank"
        rel="noreferrer"
        className="label inline-flex h-8 shrink-0 items-center rounded-full bg-face px-4 text-face-fg transition-opacity hover:opacity-85"
      >
        GitHub ↗
      </a>
    </div>
  );
}

/** Public demo notice: the dot-matrix "1" reads like the run clock, counting the visitor's one live prompt. */
function WipNotice({ left }: { left: number | null }) {
  return (
    <aside className="mx-auto w-full max-w-[80rem] px-4 pt-4 lg:px-8">
      <div className="flex items-center gap-5 rounded-[20px] bg-face py-3 pl-5 pr-6 text-face-fg">
        <span
          aria-hidden
          className={cn(
            'min-w-[1ch] font-dot text-[44px] font-black leading-none tabular-nums',
            left === 0 ? 'text-face-muted' : 'text-[var(--face-red)]',
          )}
        >
          {left ?? ''}
        </span>
        <p className="max-w-[68ch] text-[14px] leading-snug">
          <span className="font-medium">Splice is still a work in progress,</span>{' '}
          <span className="text-face-muted">
            {left === 0
              ? 'and you’ve already used the live prompt that each visitor gets, but the recorded runs are still here for you to explore as much as you like.'
              : 'so each visitor gets one live prompt to test out its features, and the recorded runs are there to explore as much as you like.'}
          </span>
        </p>
      </div>
    </aside>
  );
}

export function RunViewer() {
  const runner = useAgentRunner();
  const { state } = runner;
  const [palette, setPalette] = useState(false);
  const [runsOpen, setRunsOpen] = useState(false); // mobile only: the runs list is collapsed by default
  const searchRef = useRef<HTMLInputElement>(null);
  const mod = useModGlyph();

  const running = state.status === 'planning' || state.status === 'running';
  const selected = state.selectedStepId;
  const editSelected = () => {
    const step = state.steps.find((i) => i.id === selected) ?? state.steps.find((i) => i.status === 'paused');
    if (step && step.status !== 'streaming-plan') runner.beginEdit(step.id);
  };
  const toggleMode = () => runner.setMode(state.mode === 'replay' ? 'live' : 'replay');
  const searchRuns = () => {
    setRunsOpen(true);
    requestAnimationFrame(() => searchRef.current?.focus()); // after the mobile list un-hides
  };

  useHotkeys((combo) => {
    if (combo === 'mod+k') return setPalette((p) => !p), true;
    if (combo === 'mod+s') return void runner.share(), true; // also overrides the browser's Save page
    if (combo === 'escape') {
      if (palette) setPalette(false);
      else if (state.editingStepId) runner.cancelEdit();
      else if (selected) runner.select(null);
      else return false;
      return true;
    }
    if (palette || state.editingStepId) return false;
    switch (combo) {
      case 'space':
        runner.togglePause();
        return true;
      case 'arrowdown':
      case 'j':
        runner.moveSelection(1);
        return true;
      case 'arrowup':
      case 'k':
        runner.moveSelection(-1);
        return true;
      case 'e':
      case 'enter':
        editSelected();
        return true;
      case 'r':
        if (state.mode !== 'replay') return false;
        runner.restart();
        return true;
      case 'l':
        toggleMode();
        return true;
      case '/':
        searchRuns();
        return true;
    }
    return false;
  });

  // Grouped and in display order: the palette's arrow keys walk this array.
  const commands: PaletteCommand[] = [
    { group: 'Run', id: 'pause', label: running ? 'Pause run' : 'Resume run', keys: ['Space'], run: runner.togglePause,
      disabled: !running && state.status !== 'paused' && state.status !== 'error' },
    { group: 'Run', id: 'edit', label: 'Edit selected step', keys: ['E'], run: editSelected, disabled: state.steps.length === 0 },
    { group: 'Run', id: 'restart', label: 'Restart replay', keys: ['R'], run: runner.restart, disabled: state.mode !== 'replay' },
    { group: 'Go to', id: 'search', label: 'Search runs', keys: ['/'], run: searchRuns },
    { group: 'Go to', id: 'mode', label: state.mode === 'replay' ? 'Switch to Live' : 'Switch to Replay', keys: ['L'], run: toggleMode },
    ...(state.mode === 'replay'
      ? [{ group: 'Go to', id: 'live-here', label: 'Continue this run live', run: runner.continueLive, disabled: state.status !== 'paused' }]
      : []),
    { group: 'Share', id: 'share', label: 'Copy share link', keys: [mod === '⌘' ? '⌘' : 'Ctrl', 'S'], run: runner.share, disabled: !state.goal },
  ];

  return (
    <MotionConfig reducedMotion="user">
      <WipNotice left={runner.promptsLeft} />
      <Credits />
      <Hud runner={runner} onPalette={() => setPalette(true)} />
      <div className="mx-auto grid w-full max-w-[80rem] grid-cols-[minmax(0,1fr)] px-4 lg:grid-cols-[340px_minmax(0,1fr)] lg:gap-x-16 lg:px-8">
        <RunPanel runner={runner} searchRef={searchRef} listOpen={runsOpen} setListOpen={setRunsOpen} />
        <main className="min-w-0 pb-24">
          <RunHeader runner={runner} />
          <Timeline runner={runner} />
        </main>
      </div>
      <CommandPalette open={palette} onClose={() => setPalette(false)} commands={commands} />
      <Toast notice={runner.notice} />
    </MotionConfig>
  );
}
