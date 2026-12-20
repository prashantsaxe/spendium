'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useState } from 'react';

/** Narration for a 3–28s wait. Not a fake progress bar: these are the
 * steps the agent actually takes, cycled while the request is open, and the
 * last one holds. Elapsed seconds appear once the wait is noticeable. */
const STATES = [
  'Reading your question',
  'Looking through your transactions',
  'Checking your rules',
  'Working out the numbers',
  'Writing the answer',
];
const HOLD_MS = 2600;

export function ThinkingLine() {
  const [index, setIndex] = useState(0);
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    const started = Date.now();
    const timer = setInterval(() => {
      const elapsed = Date.now() - started;
      setSeconds(Math.floor(elapsed / 1000));
      setIndex(Math.min(STATES.length - 1, Math.floor(elapsed / HOLD_MS)));
    }, 250);
    return () => clearInterval(timer);
  }, []);

  return (
    <div role="status" aria-live="polite" className="flex items-center gap-2.5 py-1 text-[13px]">
      <span aria-hidden className="relative grid size-4 place-items-center">
        <span className="absolute size-2 animate-ping rounded-full bg-accent/50 [animation-duration:1.6s] motion-reduce:animate-none" />
        <span className="size-1.5 rounded-full bg-accent" />
      </span>
      <span className="relative h-5 min-w-0 flex-1 overflow-hidden">
        <AnimatePresence initial={false}>
          <motion.span
            key={index}
            className="t-shimmer absolute inset-0 truncate leading-5"
            initial={{ opacity: 0, y: 8, filter: 'blur(2px)' }}
            animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
            exit={{ opacity: 0, y: -8, filter: 'blur(2px)' }}
            transition={{ duration: 0.15, ease: 'easeInOut' }}
          >
            {STATES[index]}
          </motion.span>
        </AnimatePresence>
      </span>
      {seconds >= 6 && (
        <span className="shrink-0 text-[12px] text-subtle tabular-nums">{seconds}s</span>
      )}
    </div>
  );
}
