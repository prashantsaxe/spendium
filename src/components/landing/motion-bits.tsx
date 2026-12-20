'use client';

import { animate, motion, useReducedMotion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import { EASE } from '@/lib/motion';

/** Fades a block up once, the first time it scrolls into view. Small
 * distance, ease-out, no blur: a page section settling, not flying in. */
export function Reveal({
  children,
  delay = 0,
  className,
}: {
  children: React.ReactNode;
  delay?: number;
  className?: string;
}) {
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y: 16 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '0px 0px -12% 0px' }}
      transition={{ duration: 0.6, ease: EASE, delay }}
    >
      {children}
    </motion.div>
  );
}

const inr = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;

/** An amount that rolls to its new value instead of swapping. Tabular figures
 * so the digits never jitter their neighbours. */
export function RollingAmount({
  value,
  className,
}: {
  value: number;
  className?: string;
}) {
  const reduced = useReducedMotion();
  const current = useRef(value);
  const [display, setDisplay] = useState(value);

  useEffect(() => {
    if (reduced) {
      current.current = value;
      return;
    }
    const controls = animate(current.current, value, {
      duration: 0.7,
      ease: EASE,
      onUpdate: (v) => {
        current.current = v;
        setDisplay(v);
      },
    });
    return () => controls.stop();
  }, [value, reduced]);

  return (
    <span className={className} style={{ fontFeatureSettings: '"lnum","tnum"' }}>
      {inr(reduced ? value : display)}
    </span>
  );
}
