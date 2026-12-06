'use client';

import { motion, useReducedMotion } from 'framer-motion';
import { useState } from 'react';
import { Markdown } from '@/components/Markdown';
import { Pixel, Ring, TOOL_PIXEL } from '@/components/ui';
import { formatSeconds, useElapsed } from '@/hooks/useElapsed';
import { cn } from '@/lib/cn';
import { SYNTHESIS_ID, type AgentStep, type Mode } from '@/lib/run/types';

export const spring = { type: 'spring', stiffness: 500, damping: 40, mass: 0.8 } as const;

/** Spoken status. Queued steps get no visible label: the hollow marker and outline already say it. */
export function statusOf(step: AgentStep): { label: string; cls: string; visible: boolean } {
  switch (step.status) {
    case 'streaming-plan':
      return { label: 'Planning', cls: 'text-muted', visible: false };
    case 'queued':
      return { label: 'Queued', cls: 'text-muted', visible: false };
    case 'running':
      return { label: step.attempt > 1 ? 'Regenerating' : 'Running', cls: 'text-red-text', visible: true };
    case 'paused':
      return { label: 'Paused', cls: 'text-amber-text', visible: true };
    case 'completed':
      return { label: 'Done', cls: 'text-ink', visible: true };
    case 'stale':
      return { label: 'Stale', cls: 'text-muted', visible: true };
    case 'error':
      return { label: 'Failed', cls: 'text-red-text', visible: true };
  }
}

function Timer({ step, activeStartedAt }: { step: AgentStep; activeStartedAt: number | null }) {
  const ms = useElapsed(step.elapsedMs, activeStartedAt, step.status === 'running');
  if (step.attempt === 0 && step.status !== 'running') return null;
  return (
    <span className={cn('font-mono text-[12px] tabular-nums', step.status === 'running' || step.status === 'completed' ? 'text-ink' : 'text-muted')}>
      {formatSeconds(ms)}
    </span>
  );
}

/** The query is the visible part; the raw tool result opens underneath. */
function ToolCallRow({ step }: { step: AgentStep }) {
  const tc = step.toolCall!;
  const pending = tc.result === null;
  return (
    <details className="group/tool mt-4 rounded-[12px] bg-inset">
      <summary
        className={cn(
          'flex list-none items-center gap-3 px-4 py-2.5 font-mono text-[12px] text-ink [&::-webkit-details-marker]:hidden',
          pending ? 'cursor-default' : 'cursor-pointer',
        )}
        onClick={(e) => pending && e.preventDefault()}
      >
        <span className="min-w-0 flex-1 truncate">{tc.query}</span>
        {pending ? (
          <span className={cn('label text-[10px]', step.status === 'paused' ? 'text-amber-text' : 'text-red-text')}>
            {step.status === 'paused' ? 'Interrupted' : 'Calling'}
          </span>
        ) : (
          <>
            <span className="sr-only">Show tool result</span>
            <Pixel name="chevron" className="size-2.5 text-muted transition-transform group-open/tool:rotate-180" />
          </>
        )}
      </summary>
      {!pending && (
        <p className="whitespace-pre-wrap border-t border-line px-4 py-3 text-[13px] leading-[1.55] text-dim">{tc.result}</p>
      )}
    </details>
  );
}

function Output({ step, defaultOpen }: { step: AgentStep; defaultOpen: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  const live = step.status === 'running' || step.status === 'paused';
  const expanded = live || open;
  return (
    <div className="pt-5">
      <div
        id={`out-${step.id}`}
        className={cn(!expanded && 'max-h-[5.5rem] overflow-hidden [mask-image:linear-gradient(to_bottom,black_45%,transparent)]')}
      >
        <Markdown text={step.output} className={cn(step.status === 'running' && 'streaming')} />
      </div>
      {!live && (
        <button
          type="button"
          aria-expanded={open}
          aria-controls={`out-${step.id}`}
          onClick={() => setOpen((o) => !o)}
          className="label mt-4 inline-flex items-center gap-2 text-[10px] text-muted hover:text-ink"
        >
          {open ? 'Hide output' : 'Show output'}
          <Pixel name="chevron" className={cn('size-2.5 transition-transform', open && 'rotate-180')} />
        </button>
      )}
    </div>
  );
}

const iconBtn =
  'grid size-6 place-items-center rounded-full text-muted opacity-0 transition-opacity hover:bg-inset hover:text-ink focus-visible:opacity-100 group-hover/card:opacity-100';

export function StepCard({
  step,
  index,
  total,
  mode,
  selected,
  activeStartedAt,
  onEdit,
  onSelect,
  onReplayFrom,
}: {
  step: AgentStep;
  index: number;
  total: number;
  mode: Mode;
  selected: boolean;
  activeStartedAt: number | null;
  onEdit: () => void;
  onSelect: () => void;
  onReplayFrom: (() => void) | null;
}) {
  const reduce = useReducedMotion();
  const isSynthesis = step.id === SYNTHESIS_ID;
  const editable = !isSynthesis && step.status !== 'streaming-plan';
  const regenerating = step.status === 'running' && step.attempt > 1;
  const simulated = mode === 'replay' && (step.attempt > 1 || step.prompt !== null);
  const flashKey = step.status === 'stale' ? `stale-${step.attempt}` : regenerating ? `regen-${step.attempt}` : null;
  const status = statusOf(step);
  // Once a step has results, its plan rationale only restates the title.
  const showRationale = !step.prompt && step.rationale && !step.toolCall && !step.output && !isSynthesis;

  return (
    <motion.article
      layoutId={`step-${step.id}`}
      transition={spring}
      aria-label={`${isSynthesis ? 'Final synthesis' : `Step ${index + 1} of ${total}`}: ${step.title}, ${status.label}`}
      aria-current={step.status === 'running' ? 'step' : undefined}
      onClick={(e) => {
        if ((e.target as Element).closest('button, summary, details, a')) return;
        onSelect();
        if (editable) onEdit();
      }}
      className={cn(
        'group/card relative overflow-hidden rounded-[22px] p-[18px] transition-[border-color,background-color,box-shadow] duration-200 sm:rounded-[24px] sm:p-6',
        editable && 'cursor-pointer',
        isSynthesis
          ? cn('on-ink bg-face', step.status === 'running' && 'shadow-[inset_0_0_0_1.5px_var(--red)]')
          : {
              'bg-card hover:shadow-[inset_0_0_0_1px_var(--line)]': step.status === 'completed',
              'border border-line hover:border-faint': step.status === 'queued',
              'border border-dashed border-line': step.status === 'streaming-plan',
              'border-[1.5px] border-red bg-raised': step.status === 'running' || step.status === 'error',
              'border-[1.5px] border-amber bg-card': step.status === 'paused',
              'border-[1.5px] border-dashed border-muted bg-card': step.status === 'stale',
            },
        selected && 'ring-2 ring-[var(--ring)] ring-offset-2 ring-offset-bg',
      )}
    >
      {flashKey && !reduce && (
        <motion.div
          key={flashKey}
          aria-hidden
          initial={{ opacity: 0.6 }}
          animate={{ opacity: 0 }}
          transition={{ duration: 0.9, ease: 'easeOut' }}
          className="pointer-events-none absolute inset-0 bg-ink/10"
        />
      )}

      <motion.div layout="position" className={cn(step.status === 'paused' && 'opacity-70')}>
        <header className="flex min-h-5 items-center gap-3">
          {isSynthesis ? (
            <h3 className="min-w-0 flex-1 text-[16px] font-medium leading-snug tracking-[-0.01em] sm:text-[18px]">{step.title}</h3>
          ) : (
            <span className={cn('label flex min-w-0 items-center gap-2', step.status === 'queued' ? 'text-muted/80' : 'text-muted')}>
              <Pixel name={TOOL_PIXEL[step.tool]} className="size-3" />
              <span className="truncate">{step.tool}</span>
            </span>
          )}
          <span className="ml-auto flex shrink-0 items-center gap-2.5">
            {onReplayFrom && (
              <button type="button" onClick={onReplayFrom} aria-label={`Replay from step ${index + 1}`} title="Replay from here" className={iconBtn}>
                <Pixel name="rewind" className="size-3" />
              </button>
            )}
            {editable && (
              <button
                type="button"
                onClick={() => {
                  onSelect();
                  onEdit();
                }}
                aria-label={`Edit step ${index + 1}`}
                title="Edit step (E)"
                className={iconBtn}
              >
                <Pixel name="pencil" className="size-3" />
              </button>
            )}
            {status.visible && <span className={cn('label', status.cls)}>{status.label}</span>}
            {step.status === 'running' && <Ring />}
            <Timer step={step} activeStartedAt={activeStartedAt} />
          </span>
        </header>

        {!isSynthesis && (
          <h3 className="mt-3 max-w-[40em] text-[16px] font-medium leading-snug tracking-[-0.01em] text-ink sm:text-[18px]">{step.title}</h3>
        )}
        {step.prompt ? (
          <p className="mt-1.5 max-w-[60ch] text-[14px] leading-snug text-muted">
            <span className="text-ink">Your instructions:</span> {step.prompt}
          </p>
        ) : (
          showRationale && <p className="mt-1.5 max-w-[60ch] text-[14px] leading-snug text-muted">{step.rationale}</p>
        )}

        {step.toolCall && <ToolCallRow step={step} />}
        {step.output && <Output step={step} defaultOpen={isSynthesis} />}

        {step.status === 'error' && step.error && (
          <div role="alert" className="mt-4 rounded-[14px] bg-red px-4 py-3 text-white">
            <p className="label text-[10px]">Failed</p>
            <p className="mt-1 text-[14px] font-medium">{step.error}. Press Space to retry.</p>
          </div>
        )}

        {simulated && (
          <p className="mt-3 text-[12px] text-muted">Replay re-runs use the recorded output. Switch to Live to regenerate for real.</p>
        )}
      </motion.div>
    </motion.article>
  );
}
