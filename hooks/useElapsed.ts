'use client';

import { useEffect, useState } from 'react';

/** Live elapsed ms for the active item. Ticks only while running; frozen value otherwise. */
export function useElapsed(elapsedMs: number, startedAt: number | null, running: boolean) {
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (!running) return;
    const tick = () => setNow(Date.now());
    tick();
    const id = setInterval(tick, 50); // the readout has 0.1 s resolution; no need for rAF
    return () => clearInterval(id);
  }, [running]);
  return running && startedAt !== null && now ? elapsedMs + Math.max(0, now - startedAt) : elapsedMs;
}

export const formatSeconds = (ms: number) => `${(ms / 1000).toFixed(1)}s`;
