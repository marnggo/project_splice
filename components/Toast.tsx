'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useState } from 'react';

/** One message at a time, bottom center, gone after 3.5 s. Announced politely to screen readers. */
export function Toast({ notice }: { notice: { id: number; text: string } | null }) {
  const [dismissed, setDismissed] = useState<number | null>(null);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setDismissed(notice.id), 3500);
    return () => clearTimeout(t);
  }, [notice]);
  const shown = notice && notice.id !== dismissed ? notice : null;

  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-5 z-40 flex justify-center px-4">
      <AnimatePresence>
        {shown && (
          <motion.p
            key={shown.id}
            initial={{ opacity: 0, y: 16, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 4, scale: 0.97, transition: { duration: 0.15 } }}
            transition={{ type: 'spring', stiffness: 520, damping: 28 }}
            className="rounded-full bg-face px-5 py-3 text-[13px] font-medium text-face-fg shadow-[0_12px_32px_-12px_rgb(0_0_0/0.45)]"
          >
            {shown.text}
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  );
}
