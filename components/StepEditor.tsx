'use client';

import { motion } from 'framer-motion';
import { useId, useState } from 'react';
import { spring } from '@/components/StepCard';
import { Kbd, Pixel, TOOL_PIXEL } from '@/components/ui';
import { isMac, useModGlyph } from '@/hooks/useHotkeys';
import type { AgentStep } from '@/lib/run/types';

/** Inline editor. Shares the card's layoutId, so the card morphs into it in place: no modal. */
export function StepEditor({
  step,
  index,
  downstream,
  recorded,
  onSave,
  onCancel,
  onDelete,
}: {
  step: AgentStep;
  index: number;
  downstream: number;
  /** Replay mode: a re-run replays the recording, so say so before they save (D2). */
  recorded: boolean;
  onSave: (title: string, prompt: string | null) => void;
  onCancel: () => void;
  onDelete: () => void;
}) {
  const [title, setTitle] = useState(step.title);
  const [prompt, setPrompt] = useState(step.prompt ?? '');
  const id = useId();
  const mod = useModGlyph();
  const hasOutput = step.status !== 'queued' && step.status !== 'stale';
  const save = () => title.trim() && onSave(title.trim(), prompt.trim() || null);

  // The consequence in ink, the follow-up dimmed.
  const [effect, then] =
    hasOutput && downstream > 0
      ? [`Saving marks this step and ${downstream} later step${downstream > 1 ? 's' : ''} stale`, ' — they re-run when you resume.']
      : hasOutput
        ? ['Saving marks this step stale', ' — it re-runs when you resume.']
        : ['This step hasn’t run yet', ' — it uses your changes when it does.'];

  const field = 'w-full rounded-[14px] text-ink outline-none placeholder:text-muted';

  return (
    <motion.article
      layoutId={`step-${step.id}`}
      transition={spring}
      className="relative overflow-hidden rounded-[22px] border-[1.5px] border-ink bg-raised sm:rounded-[24px]"
    >
      <motion.form
        layout="position"
        aria-label={`Edit step ${index + 1}`}
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (isMac() ? e.metaKey : e.ctrlKey)) {
            e.preventDefault();
            save();
          }
        }}
        className="p-[18px] sm:p-6"
      >
        <div className="flex items-center gap-2">
          <Pixel name={TOOL_PIXEL[step.tool]} className="size-3" />
          <span className="label">Edit step {String(index + 1).padStart(2, '0')}</span>
        </div>

        <label htmlFor={`${id}-title`} className="label mt-6 block text-[10px] text-muted">
          Title
        </label>
        <input
          id={`${id}-title`}
          autoFocus
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={200}
          className={`${field} mt-2 h-12 border-[1.5px] border-ink bg-white px-4 text-[16px] dark:bg-black`}
        />

        <label htmlFor={`${id}-prompt`} className="label mt-5 block text-[10px] text-muted">
          Instructions
        </label>
        <textarea
          id={`${id}-prompt`}
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          maxLength={2000}
          rows={3}
          placeholder={step.rationale || 'Tell the agent what to do differently in this step.'}
          className={`${field} mt-2 resize-y bg-inset px-4 py-3.5 text-[15px] leading-[1.45] focus:shadow-[inset_0_0_0_1.5px_var(--ink)]`}
        />

        <p className="mt-4 text-[14px] leading-snug text-muted">
          <span className="text-ink">{effect}</span>
          {then}
        </p>
        {recorded && hasOutput && (
          <p className="mt-1 text-[13px] text-muted">This is a recorded run, so the re-run replays the recorded output. Use Continue live for a real one.</p>
        )}

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={onDelete}
            className="label inline-flex h-8 items-center gap-2 rounded-full px-3 text-red-text hover:bg-red/10"
          >
            <Pixel name="trash" className="size-3" />
            Delete
          </button>
          <div className="flex items-center gap-2">
            <button type="button" onClick={onCancel} className="label inline-flex h-8 items-center gap-2 rounded-full px-3 hover:bg-inset">
              Cancel <Kbd className="text-muted">Esc</Kbd>
            </button>
            <button
              type="submit"
              disabled={!title.trim()}
              className="label inline-flex h-8 items-center gap-2.5 rounded-full bg-face pl-4 pr-2 text-face-fg transition-opacity hover:opacity-85 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Save <Kbd>{mod === '⌘' ? '⌘' : 'Ctrl'} ⏎</Kbd>
            </button>
          </div>
        </div>
      </motion.form>
    </motion.article>
  );
}
