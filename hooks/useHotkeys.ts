'use client';

import { useEffect, useEffectEvent, useSyncExternalStore } from 'react';

// The single global keydown listener (architecture.md §9).

export const isMac = () => typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
const noop = () => () => {};
/** "⌘" on macOS, "Ctrl" elsewhere. Server renders "Ctrl", so hydration never mismatches. */
export const useModGlyph = () => useSyncExternalStore(noop, () => (isMac() ? '⌘' : 'Ctrl'), () => 'Ctrl');

/** "mod+k", "space", "e", "arrowup", "escape" … `mod` = ⌘ on macOS, Ctrl elsewhere. */
export function comboOf(e: KeyboardEvent) {
  const mod = isMac() ? e.metaKey : e.ctrlKey;
  const key = e.key === ' ' ? 'space' : e.key.toLowerCase();
  return mod ? `mod+${key}` : key;
}

const PASS_WHILE_TYPING = new Set(['escape', 'mod+k']);

/** `onCombo` returns true when it handled the key (default is then prevented). */
export function useHotkeys(onCombo: (combo: string, e: KeyboardEvent) => boolean) {
  const handle = useEffectEvent((e: KeyboardEvent) => {
    if (e.isComposing || e.altKey) return;
    const combo = comboOf(e);
    const typing = e.target instanceof Element && e.target.closest('input, textarea, select, [contenteditable="true"]');
    if (typing && !PASS_WHILE_TYPING.has(combo)) return;
    if (onCombo(combo, e)) e.preventDefault();
  });
  useEffect(() => {
    window.addEventListener('keydown', handle);
    return () => window.removeEventListener('keydown', handle);
  }, []);
}
