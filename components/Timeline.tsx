'use client';

import { AnimatePresence, LayoutGroup, motion } from 'framer-motion';
import { useEffect, useState } from 'react';
import { StepCard, spring } from '@/components/StepCard';
import { StepEditor } from '@/components/StepEditor';
import { Pixel } from '@/components/ui';
import type { AgentRunner } from '@/hooks/useAgentRunner';
import { cn } from '@/lib/cn';
import { allItems } from '@/lib/run/reducer';
import { SYNTHESIS_ID, type AgentStep } from '@/lib/run/types';

/** Marker on the track. The numbers are real: steps run in this order. */
function Node({ step, n }: { step: AgentStep; n: number | null }) {
  const s = step.status;
  const num = n === null ? null : String(n).padStart(2, '0');
  if (n === null)
    return (
      <span
        aria-hidden
        className={cn(
          'relative z-10 grid size-7 place-items-center rounded-[9px] bg-face text-face-fg',
          s === 'running' && 'outline outline-[1.5px] outline-offset-2 outline-red',
        )}
      >
        <Pixel name="spark" className="size-3" />
      </span>
    );
  if (s === 'completed')
    return (
      <span aria-hidden className="relative z-10 grid size-7 place-items-center rounded-full bg-face text-face-fg">
        <Pixel name="check" className="size-3" />
      </span>
    );
  if (s === 'error')
    return (
      <span aria-hidden className="relative z-10 grid size-7 place-items-center rounded-full bg-red text-white">
        <Pixel name="alert" className="size-3" />
      </span>
    );
  if (s === 'running')
    return (
      <span aria-hidden className="relative z-10 grid size-7 place-items-center rounded-full bg-bg">
        <svg viewBox="0 0 28 28" className="absolute inset-0 size-7">
          <circle cx="14" cy="14" r="12.75" fill="none" stroke="var(--line)" strokeWidth="2.5" />
          <circle
            cx="14" cy="14" r="12.75" fill="none" stroke="var(--red)" strokeWidth="2.5"
            pathLength={100} strokeDasharray="62 100"
            className="origin-center motion-safe:animate-[spin_1.6s_linear_infinite]"
          />
        </svg>
        <span className="label text-[11px] tracking-normal text-red-text">{num}</span>
      </span>
    );
  return (
    <span
      aria-hidden
      className={cn('label relative z-10 grid size-7 place-items-center rounded-full border-[1.5px] bg-bg tracking-normal', {
        'border-faint text-muted': s === 'queued',
        'border-dashed border-faint text-muted': s === 'streaming-plan',
        'border-amber text-amber-text': s === 'paused',
        'border-dashed border-muted text-muted': s === 'stale',
      })}
    >
      {num}
    </span>
  );
}

/** Track segment below a marker: inks in once the step is done. */
function Segment({ lit }: { lit: boolean }) {
  return (
    <span aria-hidden className="absolute -bottom-3 left-[13px] top-[52px] w-0.5 rounded-full bg-line">
      <motion.span
        className="absolute inset-0 origin-top rounded-full bg-ink"
        initial={false}
        animate={{ scaleY: lit ? 1 : 0 }}
        transition={{ duration: 0.45, ease: [0.2, 0, 0, 1] }}
      />
    </span>
  );
}

/** True once 8s pass with no click or key, so a skimmer gets nudged to try the one thing that matters. */
function useIdleHint(active: boolean) {
  const [hint, setHint] = useState(false);
  useEffect(() => {
    if (!active) return;
    let touched = false;
    const stop = () => {
      touched = true;
      setHint(false);
    };
    window.addEventListener('pointerdown', stop, { once: true });
    window.addEventListener('keydown', stop, { once: true });
    const t = setTimeout(() => !touched && setHint(true), 8000);
    return () => {
      clearTimeout(t);
      window.removeEventListener('pointerdown', stop);
      window.removeEventListener('keydown', stop);
    };
  }, [active]);
  return hint && active;
}

export function Timeline({ runner }: { runner: AgentRunner }) {
  const { state } = runner;
  const items = allItems(state);
  const showSynthesis = state.planComplete;
  const hint = useIdleHint(state.mode === 'replay' && state.steps.length > 0 && state.editingStepId === null);

  // keep keyboard selection in view
  useEffect(() => {
    if (!state.selectedStepId) return;
    document.getElementById(`row-${state.selectedStepId}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [state.selectedStepId]);

  return (
    <LayoutGroup>
      <ol aria-label="Run steps" className="relative">
        <AnimatePresence initial={false} mode="popLayout">
          {items.map((step, i) => {
            const isSynthesis = step.id === SYNTHESIS_ID;
            if (isSynthesis && !showSynthesis) return null;
            const last = isSynthesis || (!showSynthesis && i === state.steps.length - 1);
            return (
              <motion.li
                key={step.id}
                id={`row-${step.id}`}
                layout="position"
                transition={spring}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, transition: { duration: 0.15 } }}
                className="relative grid grid-cols-[28px_minmax(0,1fr)] gap-x-3 pb-3 sm:gap-x-4"
              >
                {hint && i === 0 && (
                  <>
                    <div aria-hidden className="pointer-events-none absolute bottom-3 left-[40px] top-0 right-0 z-10 rounded-[22px] ring-2 ring-red motion-safe:animate-pulse sm:left-[44px] sm:rounded-[24px]" />
                    <span aria-hidden className="label pointer-events-none absolute -top-2.5 right-4 z-10 rounded-full bg-red px-2.5 py-1 text-[10px] text-white">
                      Click a step to rewrite it
                    </span>
                  </>
                )}
                <div className="relative pt-[18px]">
                  {/* Re-keyed per status, so every change of state lands with a small pop. */}
                  <motion.span
                    key={step.status}
                    className="relative z-10 block size-7"
                    initial={{ scale: 0.55 }}
                    animate={{ scale: 1 }}
                    transition={{ type: 'spring', stiffness: 600, damping: 18 }}
                  >
                    <Node step={step} n={isSynthesis ? null : i + 1} />
                  </motion.span>
                  {!last && <Segment lit={step.status === 'completed'} />}
                </div>
                {state.editingStepId === step.id ? (
                  <StepEditor
                    step={step}
                    index={i}
                    downstream={state.steps.slice(i + 1).filter((d) => d.status !== 'queued' && d.status !== 'stale').length}
                    recorded={state.mode === 'replay' && !!state.fixtureId}
                    onSave={(title, prompt) => runner.commitEdit(step.id, title, prompt)}
                    onCancel={runner.cancelEdit}
                    onDelete={() => runner.deleteStep(step.id)}
                  />
                ) : (
                  <StepCard
                    step={step}
                    index={i}
                    total={state.steps.length}
                    mode={state.mode === 'replay' && state.fixtureId ? 'replay' : 'live'}
                    selected={state.selectedStepId === step.id}
                    activeStartedAt={state.activeStartedAt}
                    onSelect={() => runner.select(step.id)}
                    onEdit={() => runner.beginEdit(step.id)}
                    onReplayFrom={
                      state.mode === 'replay' && !isSynthesis && state.planComplete ? () => runner.replayFrom(step.id) : null
                    }
                  />
                )}
              </motion.li>
            );
          })}
        </AnimatePresence>
      </ol>
    </LayoutGroup>
  );
}
