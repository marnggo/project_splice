'use client';

import { useEffect, useRef, useState } from 'react';
import { Kbd, Pixel } from '@/components/ui';
import type { AgentRunner } from '@/hooks/useAgentRunner';
import { formatSeconds } from '@/hooks/useElapsed';
import { activeItem, allItems } from '@/lib/run/reducer';
import { SYNTHESIS_ID, type RunState } from '@/lib/run/types';
import { SITE } from '@/lib/site';

const SUGGESTIONS = [
  'Pricing strategy for a B2B note-taking app entering the EU',
  'Churn drivers for a meditation app with a free tier',
  'Hiring plan for a 12-person product design team',
];

/** Full sentence for screen readers. Sighted users read the same facts off the clock, cards and buttons. */
function statusLine(s: RunState): string {
  const active = activeItem(s);
  const n = s.steps.length;
  const at = active ? (active.id === SYNTHESIS_ID ? 'the final synthesis' : `step ${s.steps.indexOf(active) + 1}`) : null;
  const stale = allItems(s).filter((i) => i.status === 'stale').length;
  const editing = s.steps.findIndex((i) => i.id === s.editingStepId);
  if (editing >= 0) return `Editing step ${editing + 1}. The run stays paused until you save or cancel.`;
  switch (s.status) {
    case 'idle':
      return 'Describe a goal. The agent plans it, runs each step, then writes up the result.';
    case 'planning':
      return `Planning${n ? `, ${n} step${n > 1 ? 's' : ''} so far` : ''}. Space pauses.`;
    case 'running':
      return `Running ${at ?? 'the next step'} of ${n}. Space pauses.`;
    case 'paused':
      return stale ? `${stale} stale. Space re-runs them from the first change.` : `Paused${at ? ` at ${at}` : ''}. Space resumes.`;
    case 'completed':
      return `Finished in ${formatSeconds(allItems(s).reduce((t, i) => t + i.elapsedMs, 0))}.`;
    case 'error':
      return `${allItems(s).find((i) => i.status === 'error')?.error ?? 'The run stopped'}. Space retries.`;
  }
}

/** The goal's subject in ink, its qualifier (after "(", ":" or "—") dimmed, so the subject alone still reads. */
function Goal({ text }: { text: string }) {
  const m = text.match(/^(.+?)(\s*[(:—][\s\S]*)$/);
  return (
    <h1 className="max-w-[19em] text-balance text-[26px] font-medium leading-[1.15] tracking-[-0.02em] text-ink lg:text-[40px]">
      {m ? m[1] : text}
      {m && <span className="text-dim-lg">{m[2]}</span>}
    </h1>
  );
}

const PROMPTS = [
  "What's the plan for today?",
  "What's the next step?",
  'What should we figure out?',
  'What decision are you weighing?',
  'What do you want researched?',
];
const PROMPT_KEY = 'splice.goalPrompt';

function GoalInput({ onRun, disabled }: { onRun: (goal: string) => void; disabled: boolean }) {
  const [goal, setGoal] = useState('');
  // A different prompt each visit: the next one after the last shown. Client-only (this box never server-renders).
  const [prompt] = useState(() => {
    try {
      return (Number(localStorage.getItem(PROMPT_KEY) ?? -1) + 1) % PROMPTS.length;
    } catch {
      return 0;
    }
  });
  const ref = useRef<HTMLTextAreaElement>(null);
  const submit = () => goal.trim() && onRun(goal);

  useEffect(() => {
    try {
      localStorage.setItem(PROMPT_KEY, String(prompt)); // in an effect, so StrictMode's double init doesn't skip one
    } catch {}
  }, [prompt]);
  return (
    <div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        className="relative rounded-[28px] border-[1.5px] border-ink bg-raised p-6 transition-shadow focus-within:shadow-[0_0_0_4px_var(--ring)] lg:p-7"
      >
        <label htmlFor="goal" className="sr-only">
          Goal for the agent
        </label>
        <textarea
          id="goal"
          ref={ref}
          autoFocus
          value={goal}
          onChange={(e) => setGoal(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              submit();
            }
          }}
          rows={2}
          maxLength={500}
          disabled={disabled}
          placeholder={PROMPTS[prompt]}
          className="w-full resize-none bg-transparent text-[26px] font-medium leading-[1.18] tracking-[-0.02em] text-ink outline-none placeholder:text-dim-lg lg:text-[34px]"
        />
        <div className="mt-4 flex justify-end">
          <button
            type="submit"
            disabled={disabled || !goal.trim()}
            className="label inline-flex h-11 items-center gap-3 rounded-full bg-face pl-6 pr-3 text-[12px] text-face-fg transition-opacity hover:opacity-85 disabled:opacity-40"
          >
            Plan it <Kbd>⏎</Kbd>
          </button>
        </div>
      </form>
      <h2 className="label mt-8 text-muted">Try</h2>
      <ul className="mt-3 space-y-2">
        {SUGGESTIONS.map((t) => (
          <li key={t}>
            <button
              type="button"
              onClick={() => {
                setGoal(t);
                ref.current?.focus();
              }}
              className="group flex h-[52px] w-full items-center justify-between gap-4 rounded-full border border-line px-6 text-left text-[15px] transition-colors hover:border-ink hover:bg-raised"
            >
              <span className="truncate">{t}</span>
              <Pixel name="arrow" className="size-3 text-muted transition-[translate,color] duration-200 group-hover:translate-x-1 group-hover:text-ink" />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

const outline = 'label inline-flex h-8 items-center gap-2 rounded-full border border-ink px-4 transition-colors hover:bg-ink hover:text-bg';

/** Only what needs saying or doing that nothing else on screen already says. */
function StatusRow({ runner }: { runner: AgentRunner }) {
  const { state: s } = runner;
  const items = allItems(s);
  const stale = items.filter((i) => i.status === 'stale');
  const first = stale[0] ? (stale[0].id === SYNTHESIS_ID ? 'the synthesis' : `step ${s.steps.indexOf(stale[0]) + 1}`) : null;
  const canContinueLive = s.mode === 'replay' && s.status === 'paused' && s.editingStepId === null;
  const canNewGoal = s.mode === 'live' && s.goal && s.status !== 'planning' && s.status !== 'running' && s.status !== 'completed';
  const silentError = s.status === 'error' && !items.some((i) => i.status === 'error');
  if (!first && !canContinueLive && !canNewGoal && !silentError) return null;

  return (
    <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-3">
      {first && s.status === 'paused' && (
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span aria-hidden className="size-2 rounded-full bg-muted" />
          <span className="label">{stale.length} stale</span>
          <span className="text-[14px] text-muted">Re-run picks up from {first}.</span>
        </p>
      )}
      {silentError && (
        <p className="text-[14px] text-red-text">
          {s.mode === 'live' && runner.outOfPrompts
            ? 'You’ve used up all of your prompts, but the recorded runs are still here for you to explore as much as you like.'
            : 'The run stopped before planning finished. Press Space to retry.'}
        </p>
      )}
      {canContinueLive && (
        <button onClick={runner.continueLive} title="Run every step that isn’t done yet with the real model" className={outline}>
          <span aria-hidden className="size-1.5 rounded-full bg-red" />
          Continue live
        </button>
      )}
      {canNewGoal && (
        <button onClick={runner.newGoal} className={outline}>
          New goal
        </button>
      )}
    </div>
  );
}

export function RunHeader({ runner }: { runner: AgentRunner }) {
  const { state } = runner;
  const busy = state.status === 'planning' || state.status === 'running';
  return (
    <section className="pb-8 pt-6 lg:pt-8">
      <p aria-live="polite" className="sr-only">
        {statusLine(state)}
      </p>
      <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2 lg:mb-5">
        <p className="text-[14px] text-muted">{SITE.thesis}</p>
        {state.mode === 'replay' && state.fixtureId && state.goal && (
          <span
            title="This run was recorded. Editing a step replays its recorded output; use Continue live or switch to Live for a real re-run."
            className="label rounded-full border border-line px-2.5 py-1 text-[10px] text-muted"
          >
            Recorded run · edits are simulated
          </span>
        )}
      </div>
      {state.mode === 'live' && (state.status === 'idle' || !state.goal) ? (
        <GoalInput onRun={runner.startLive} disabled={busy} />
      ) : (
        state.goal && <Goal text={state.goal} />
      )}
      <StatusRow runner={runner} />
    </section>
  );
}
