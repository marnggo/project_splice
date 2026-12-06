'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useId, useRef, useState } from 'react';
import { Kbd, Pixel } from '@/components/ui';
import { cn } from '@/lib/cn';

export interface PaletteCommand {
  id: string;
  label: string;
  keys?: string[];
  group: string;
  disabled?: boolean;
  run: () => void;
}

/** ⌘K overlay. Owns the keyboard while open: type to filter, ↑↓ to move, Enter to run, Esc to close. */
export function CommandPalette({
  open,
  onClose,
  commands,
}: {
  open: boolean;
  onClose: () => void;
  commands: PaletteCommand[];
}) {
  return (
    <AnimatePresence>
      {open && <Panel onClose={onClose} commands={commands} />}
    </AnimatePresence>
  );
}

function Panel({ onClose, commands }: { onClose: () => void; commands: PaletteCommand[] }) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const listId = useId();
  const returnFocus = useRef<Element | null>(null);

  const q = query.trim().toLowerCase();
  const shown = commands.filter((c) => !q || c.label.toLowerCase().includes(q));
  const current = shown[Math.min(active, shown.length - 1)];

  useEffect(() => {
    returnFocus.current = document.activeElement;
    return () => (returnFocus.current as HTMLElement | null)?.focus?.();
  }, []);

  const run = (c: PaletteCommand | undefined) => {
    if (!c || c.disabled) return;
    onClose();
    c.run();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center px-4 pt-[14vh]">
      <motion.div
        aria-hidden
        className="absolute inset-0 bg-black/40"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.12 }}
        onClick={onClose}
      />
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-label="Command palette"
        initial={{ opacity: 0, y: -6, scale: 0.985 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: -4, scale: 0.99, transition: { duration: 0.1 } }}
        transition={{ type: 'spring', stiffness: 600, damping: 40 }}
        className="relative w-full max-w-[35rem] overflow-hidden rounded-[28px] bg-card shadow-[0_24px_64px_-16px_rgb(0_0_0/0.4)]"
      >
        <div className="mx-6 flex items-center gap-3 border-b border-line">
          <Pixel name="search" className="size-3.5" />
          <input
            autoFocus
            role="combobox"
            aria-expanded="true"
            aria-controls={listId}
            aria-activedescendant={current ? `${listId}-${current.id}` : undefined}
            aria-label="Search commands"
            placeholder="Type a command"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') setActive((a) => Math.min(a + 1, shown.length - 1));
              else if (e.key === 'ArrowUp') setActive((a) => Math.max(a - 1, 0));
              else if (e.key === 'Enter') run(current);
              else if (e.key === 'Tab') {} // single focus stop: trap focus in the input
              else return;
              e.preventDefault();
            }}
            className="h-16 flex-1 bg-transparent text-[17px] text-ink outline-none placeholder:text-muted focus-visible:outline-none"
          />
          <Kbd className="text-muted">Esc</Kbd>
        </div>
        <div id={listId} role="listbox" aria-label="Commands" className="max-h-[55vh] overflow-y-auto px-3 pb-3 pt-2">
          {shown.length === 0 && <p className="px-4 py-6 text-center text-[14px] text-muted">No matching commands</p>}
          {[...new Set(shown.map((c) => c.group))].map((g) => (
            <div key={g} role="group" aria-labelledby={`${listId}-g-${g}`} className="pt-2">
              <p id={`${listId}-g-${g}`} className="label px-4 pb-1.5 pt-1 text-[10px] text-muted">{g}</p>
              {shown.filter((c) => c.group === g).map((c) => (
                <div
                  key={c.id}
                  id={`${listId}-${c.id}`}
                  role="option"
                  aria-selected={c === current}
                  aria-disabled={c.disabled || undefined}
                  onMouseMove={() => setActive(shown.indexOf(c))}
                  onClick={() => run(c)}
                  className={cn(
                    'relative flex h-10 cursor-pointer items-center justify-between gap-3 rounded-full px-4 text-[15px]',
                    c === current ? 'font-medium text-face-fg' : 'text-ink',
                    c.disabled && 'cursor-not-allowed opacity-45',
                  )}
                >
                  {c === current && (
                    // One highlight that glides between rows, under the pointer or the arrow keys.
                    <motion.span
                      layoutId="palette-active"
                      aria-hidden
                      className="absolute inset-0 rounded-full bg-face"
                      transition={{ type: 'spring', stiffness: 700, damping: 45 }}
                    />
                  )}
                  <span className="relative z-10 truncate">{c.label}</span>
                  {c.keys && (
                    <span className="relative z-10 flex shrink-0 gap-1">
                      {c.keys.map((k) => <Kbd key={k}>{k}</Kbd>)}
                    </span>
                  )}
                </div>
              ))}
            </div>
          ))}
        </div>
      </motion.div>
    </div>
  );
}
