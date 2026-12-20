'use client';

import {
  AnimatePresence,
  LayoutGroup,
  motion,
  useInView,
  useReducedMotion,
} from 'framer-motion';
import { ArrowUp, BookMarked, CornerDownRight } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { cn } from 'cn';
import { LogoMark } from '@/components/shell/logo';
import { EASE } from '@/lib/motion';
import { RollingAmount } from './motion-bits';

/* ──────────────────────────────────────────────────────────────────────────
   The hero product shot: one correction told end to end.

   An Unknown vendor sits in the ledger → the user tells the copilot what it
   is → the copilot answers and saves a rule → the KPIs, the category bars and
   the rows all change in the same beat. That last beat is the product.

   Illustrative numbers only (synthetic, consistent with each other):
   Spent 41,860 → 35,860, Invested 18,000 → 24,000, Left over unchanged.
   ────────────────────────────────────────────────────────────────────────── */

type Phase = 'idle' | 'typing' | 'thinking' | 'reply' | 'applied';

const QUESTION = 'Groww is investing, not spending.';
const ANSWER =
  'Moved 2 Groww payments (₹6,000) to Trading & Investments and saved a rule. Next statement, they sort themselves.';

const ANSWER_WORDS = ANSWER.split(' ');

const INVEST = { name: 'Trading & Investments', color: '#6b7fd7' };
const UNKNOWN = { name: 'Unknown', color: '#78716c' };

const BARS_BEFORE = [
  { name: 'Food & Grocery', color: '#e0925a', amount: 12480 },
  { name: 'Travel & Trips', color: '#4fa3a5', amount: 8950 },
  { name: 'Unknown', color: '#78716c', amount: 8500 },
  { name: 'Shopping', color: '#cc78a6', amount: 6200 },
  { name: 'Subscriptions', color: '#a0a35a', amount: 3130 },
  { name: 'Transport', color: '#4fa3a5', amount: 2600 },
];
const BARS_AFTER = BARS_BEFORE.map((b) =>
  b.name === 'Unknown' ? { ...b, amount: 2500 } : b,
);

const ROWS = [
  { id: 'a', day: '6 Nov', vendor: 'Swiggy', raw: 'UPIAR/530912844017/DR/SWIGGY/AXIS/swiggy@axb', amount: 412, cat: { name: 'Food & Grocery', color: '#e0925a' } },
  { id: 'b', day: '5 Nov', vendor: 'Groww', raw: 'UPIAR/531845207731/DR/GROWW INVEST/YESB/groww.brk@yb', amount: 3000, flagged: true },
  { id: 'c', day: '4 Nov', vendor: 'Modi fuel', raw: 'UPIAR/530277610492/DR/Modifue/SBIN/ 98xxxx41@ybl', amount: 600, cat: { name: 'Transport', color: '#4fa3a5' } },
  { id: 'd', day: '2 Nov', vendor: 'Groww', raw: 'UPIAR/529901173386/DR/GROWW INVEST/YESB/groww.brk@yb', amount: 3000, flagged: true },
];

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

function useScript(active: boolean, reduced: boolean) {
  const [phase, setPhase] = useState<Phase>(reduced ? 'applied' : 'idle');
  const [typed, setTyped] = useState(reduced ? QUESTION.length : 0);
  const [words, setWords] = useState(reduced ? 999 : 0);

  useEffect(() => {
    if (!active || reduced) return;
    let cancelled = false;

    (async () => {
      while (!cancelled) {
        setPhase('idle');
        setTyped(0);
        setWords(0);
        await wait(1600);
        if (cancelled) return;

        setPhase('typing');
        for (let i = 1; i <= QUESTION.length && !cancelled; i++) {
          setTyped(i);
          await wait(38 + Math.random() * 30);
        }
        await wait(350);
        if (cancelled) return;

        setPhase('thinking');
        await wait(1500);
        if (cancelled) return;

        setPhase('reply');
        const total = ANSWER_WORDS.length;
        for (let i = 1; i <= total && !cancelled; i++) {
          setWords(i);
          await wait(60); // --stream-gap
        }
        await wait(250);
        if (cancelled) return;

        setPhase('applied');
        await wait(6200);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [active, reduced]);

  return { phase, typed, words };
}

export function HeroDemo() {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { amount: 0.3 });
  const reduced = !!useReducedMotion();
  const { phase, typed, words } = useScript(inView, reduced);

  const applied = phase === 'applied';
  const sent = phase === 'thinking' || phase === 'reply' || applied;
  const bars = [...(applied ? BARS_AFTER : BARS_BEFORE)].sort(
    (a, b) => b.amount - a.amount,
  );
  const maxBar = bars[0].amount;

  return (
    <div
      ref={ref}
      className="lp-window relative overflow-hidden rounded-[14px] bg-surface text-left"
      aria-label="Spendium dashboard: a correction in chat updates the numbers live"
      role="img"
    >
      {/* Chrome */}
      <div className="flex h-11 items-center gap-3 border-b border-border bg-background/60 px-4">
        <div className="flex gap-1.5" aria-hidden>
          <span className="size-2.5 rounded-full bg-border-strong" />
          <span className="size-2.5 rounded-full bg-border-strong" />
          <span className="size-2.5 rounded-full bg-border-strong" />
        </div>
        <div className="ml-2 flex items-center gap-2 text-[13px] text-foreground">
          <LogoMark className="size-4" />
          Overview
        </div>
        <div className="ml-auto hidden items-center gap-2 sm:flex">
          <span className="rounded-[6px] border border-border px-2 py-1 text-[12px] text-muted-foreground">
            1 – 30 Nov
          </span>
        </div>
      </div>

      <div className="grid lg:grid-cols-[1fr_320px]">
        {/* ── Main ledger ───────────────────────────────────────────── */}
        <div className="min-w-0 p-4 sm:p-5">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="page-title text-[22px] leading-none">November</h3>
            <ReviewPill count={applied ? 1 : 3} />
          </div>

          <div className="grid grid-cols-2 gap-px overflow-hidden rounded-[10px] border border-border bg-border md:grid-cols-4">
            <Kpi label="Income" value={65000} />
            <Kpi label="Spent" value={applied ? 35860 : 41860} live={applied} />
            <Kpi label="Invested (net)" value={applied ? 24000 : 18000} live={applied} />
            <Kpi label="Left over" value={5140} />
          </div>

          <div className="mt-4 hidden gap-4 md:grid md:grid-cols-[1fr_1.15fr]">
            {/* Category bars: consumption only, ranked */}
            <div className="rounded-[10px] border border-border p-4">
              <p className="mb-3 text-[12px] text-muted-foreground">
                Where it went
              </p>
              <LayoutGroup>
                <ul className="space-y-2.5">
                  {bars.map((b) => (
                    <motion.li
                      key={b.name}
                      layout="position"
                      transition={{ duration: 0.5, ease: EASE }}
                      className="text-[12px]"
                    >
                      <div className="mb-1 flex justify-between gap-2">
                        <span className="flex items-center gap-1.5 truncate">
                          <span
                            className="size-1.5 shrink-0 rounded-full"
                            style={{ background: b.color }}
                          />
                          {b.name}
                        </span>
                        <RollingAmount
                          value={b.amount}
                          className="text-muted-foreground"
                        />
                      </div>
                      <div className="h-1 rounded-full bg-raised">
                        <motion.div
                          className="h-full origin-left rounded-full"
                          style={{ background: b.color, opacity: 0.85 }}
                          initial={false}
                          animate={{ scaleX: b.amount / maxBar }}
                          transition={{ duration: 0.6, ease: EASE }}
                        />
                      </div>
                    </motion.li>
                  ))}
                </ul>
              </LayoutGroup>
            </div>

            {/* Rows: prettified vendor, raw narration underneath */}
            <div className="rounded-[10px] border border-border">
              <p className="px-4 pt-4 pb-2 text-[12px] text-muted-foreground">
                Transactions
              </p>
              <ul>
                {ROWS.map((r) => {
                  const cat = r.flagged ? (applied ? INVEST : UNKNOWN) : r.cat!;
                  const needsYou = r.flagged && !applied;
                  return (
                    <li
                      key={r.id}
                      className={cn(
                        'relative grid grid-cols-[1fr_auto] gap-x-3 border-t border-border px-4 py-2.5 transition-colors duration-500',
                        needsYou && 'bg-accent-soft',
                      )}
                    >
                      <span
                        aria-hidden
                        className={cn(
                          'absolute inset-y-0 left-0 w-[2px] bg-primary transition-opacity duration-500',
                          needsYou ? 'opacity-100' : 'opacity-0',
                        )}
                      />
                      <div className="min-w-0">
                        <p className="truncate text-[13px]">{r.vendor}</p>
                        <p className="truncate font-mono text-[10px] text-subtle">
                          {r.raw}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-[13px] tabular-nums">
                          ₹{r.amount.toLocaleString('en-IN')}
                        </p>
                        <div className="relative h-4 overflow-hidden">
                          <AnimatePresence mode="popLayout" initial={false}>
                            <motion.p
                              key={cat.name}
                              initial={{ y: 10, opacity: 0 }}
                              animate={{ y: 0, opacity: 1 }}
                              exit={{ y: -10, opacity: 0 }}
                              transition={{ duration: 0.35, ease: EASE }}
                              className="flex items-center justify-end gap-1 text-[11px] whitespace-nowrap text-muted-foreground"
                            >
                              <span
                                className="size-1.5 rounded-full"
                                style={{ background: cat.color }}
                              />
                              {cat.name}
                            </motion.p>
                          </AnimatePresence>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>
        </div>

        {/* ── Copilot ───────────────────────────────────────────────── */}
        <div className="flex min-h-[230px] flex-col border-t border-border bg-background/40 lg:min-h-[300px] lg:border-t-0 lg:border-l">
          <div className="flex h-11 items-center justify-between border-b border-border px-4">
            <span className="text-[13px]">Copilot</span>
            <span className="text-[11px] text-subtle">learns from you</span>
          </div>

          <div className="flex flex-1 flex-col justify-end gap-3 p-4">
            <AnimatePresence initial={false}>
              {sent && (
                <motion.div
                  key="q"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, transition: { duration: 0.2 } }}
                  transition={{ duration: 0.3, ease: EASE }}
                  className="ml-8 self-end rounded-[10px] rounded-br-[4px] bg-raised px-3 py-2 text-[13px]"
                >
                  {QUESTION}
                </motion.div>
              )}

              {phase === 'thinking' && (
                <motion.div
                  key="t"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0, transition: { duration: 0.12 } }}
                  className="text-[12px]"
                >
                  <span className="t-shimmer" data-text="Checking 74 transactions">
                    Checking 74 transactions
                  </span>
                </motion.div>
              )}

              {(phase === 'reply' || applied) && (
                <motion.div
                  key="a"
                  layout
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, transition: { duration: 0.2 } }}
                  transition={{ duration: 0.3, ease: EASE }}
                  className="mr-4 text-[13px] leading-relaxed"
                >
                  {/* transitions.dev streaming text: every word is laid out
                      from the start (the bubble never jumps in height), and
                      each resolves through a soft blur in order. */}
                  <p>
                    {ANSWER_WORDS.map((w, i) => (
                      <span key={i}>
                        <span className={cn('t-stream-w', i < words && 'is-in')}>
                          {w}
                        </span>{' '}
                      </span>
                    ))}
                  </p>
                  <AnimatePresence>
                    {applied && (
                      <motion.div
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.35, ease: EASE, delay: 0.15 }}
                        className="mt-2.5 flex items-center gap-2 rounded-[6px] border border-border bg-surface px-2.5 py-2 text-[12px]"
                      >
                        <BookMarked className="size-3.5 shrink-0 text-primary" />
                        <span className="truncate">
                          <span className="font-mono text-[11px]">GROWW</span>
                          <CornerDownRight className="mx-1 inline size-3 text-subtle" />
                          Trading &amp; Investments
                        </span>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <div className="p-3 pt-0">
            <div className="flex items-center gap-2 rounded-[8px] border border-border-strong bg-surface py-1.5 pr-1.5 pl-3">
              <span className="min-w-0 flex-1 truncate text-[13px]">
                {phase === 'typing' ? (
                  <>
                    {QUESTION.slice(0, typed)}
                    <span className="lp-caret ml-px inline-block h-3.5 w-px translate-y-0.5 bg-foreground" />
                  </>
                ) : (
                  <span className="text-subtle">Correct anything, ask anything</span>
                )}
              </span>
              <span
                className={cn(
                  'grid size-7 place-items-center rounded-[6px] transition-colors duration-200',
                  phase === 'typing'
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-raised text-subtle',
                )}
              >
                <ArrowUp className="size-3.5" />
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function Kpi({
  label,
  value,
  live,
}: {
  label: string;
  value: number;
  live?: boolean;
}) {
  return (
    <div className="relative bg-surface px-4 py-3.5">
      <p className="text-[12px] text-muted-foreground">{label}</p>
      <RollingAmount
        value={value}
        className="figure mt-1 block text-[22px] leading-none sm:text-[26px]"
      />
      {/* A brass tick marks the number that just changed: "a live change
          landing" is one of the three things brass is allowed to mean. */}
      <span
        aria-hidden
        className={cn(
          'absolute top-3.5 right-3.5 size-1.5 rounded-full bg-primary transition-opacity duration-500',
          live ? 'opacity-100' : 'opacity-0',
        )}
      />
    </div>
  );
}

/** "N need you" with the digit on a small drum: the column of digits slides
 * to the new value (a transitions.dev number change), so the count rolls
 * down instead of swapping. */
function ReviewPill({ count }: { count: number }) {
  return (
    <span className="flex items-center gap-1.5 rounded-full bg-accent-soft px-2.5 py-1 text-[12px] leading-[18px] text-primary">
      <span className="size-1.5 rounded-full bg-primary" />
      <span className="inline-block h-[18px] overflow-hidden tabular-nums">
        <span
          className="flex flex-col transition-transform duration-500 ease-smooth motion-reduce:transition-none"
          style={{ transform: `translateY(${-(3 - count) * 18}px)` }}
        >
          <span>3</span>
          <span>2</span>
          <span>1</span>
        </span>
      </span>
      need you
    </span>
  );
}
