'use client';

import {
  animate,
  motion,
  useMotionValue,
  useReducedMotion,
  useTransform,
} from 'framer-motion';
import { ArrowRight } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import {
  bucketOf,
  comparisonWindows,
  computeKpis,
  dateFilteredRows,
  percentChange,
} from '@/lib/dashboard';
import { formatInr, formatNumber } from '@/lib/format';
import { countedRows } from '@/lib/settlements';
import { DURATION_BASE, EASE } from '@/lib/motion';
import { useAppStore } from '@/store/use-app-store';
import {
  effectiveDateRange,
  useDashboardStore,
  useDateFilteredRows,
  useSettledSpend,
} from '@/store/use-dashboard-store';
import { useTableStore } from '@/store/use-table-store';

/**
 * The four numbers: Income, Spent, Invested (net), Left over. One surface
 * split by hairlines, not four floating cards: they're one sentence
 * ("this came in, this went out, this is what's left"), so they share a page.
 * Every number comes from `computeKpis`; this file only formats.
 */
export function KpiRow() {
  const rows = useDateFilteredRows();
  const transactions = useAppStore((s) => s.transactions);
  const dateMode = useDashboardStore((s) => s.dateMode);
  const customRange = useDashboardStore((s) => s.customRange);
  const monthFilter = useDashboardStore((s) => s.monthFilter);

  const k = useMemo(() => computeKpis(rows), [rows]);
  const settled = useSettledSpend();

  // "vs previous" only when a range is picked and the data covers the
  // whole window before it.
  const prevSpent = useMemo(() => {
    const range = effectiveDateRange({ dateMode, customRange }, monthFilter);
    const prev = range ? comparisonWindows(transactions, range)?.baselineWindow : null;
    return prev ? computeKpis(dateFilteredRows(countedRows(transactions), prev)).spent : null;
  }, [transactions, dateMode, customRange, monthFilter]);
  const spentChange = prevSpent === null ? null : percentChange(k.spent, prevSpent);

  return (
    <section aria-label="Totals for this period" className="mb-6">
      <div className="surface-card grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border bg-border lg:grid-cols-4">
        <Kpi label="Income" value={k.income}>
          {k.incomeCount > 0
            ? plural(k.incomeCount, 'credit')
            : 'None marked yet'}
        </Kpi>
        <Kpi label="Spent" value={k.spent}>
          {spentChange !== null ? (
            <Change pct={spentChange} />
          ) : k.refunds > 0 ? (
            <>after {compact(k.refunds)} refunded</>
          ) : (
            plural(k.spentCount, 'payment')
          )}
        </Kpi>
        <Kpi label="Invested (net)" value={k.invested}>
          {k.investedCount > 0 ? (
            <>
              {compact(k.investedOut)} in · {compact(k.investedIn)} out
            </>
          ) : (
            'No investment activity'
          )}
        </Kpi>
        <Kpi label="Left over" value={k.leftOver}>
          {k.leftOver < 0
            ? 'More out than in'
            : k.income > 0
              ? `${formatNumber((k.leftOver / k.income) * 100, 0)}% of income`
              : 'Income − spent − invested'}
        </Kpi>
      </div>
      <KeptAside
        neutralOut={k.neutralOut}
        neutralIn={k.neutralIn}
        neutralCount={k.neutralCount}
        settled={settled}
        unclassifiedIn={k.unclassifiedIn}
        unclassifiedCount={k.unclassifiedCount}
        rows={rows}
      />
    </section>
  );
}

function Kpi({
  label,
  value,
  children,
}: {
  label: string;
  value: number;
  children: ReactNode;
}) {
  const { ref, whole, paise } = useLiveNumber(value);
  return (
    <div className="bg-surface px-4 py-4 transition-colors duration-[var(--duration-quick)] hover:bg-raised/45 lg:px-5 lg:py-5">
      <p className="text-[11.5px] font-medium uppercase tracking-[0.06em] text-muted-foreground">{label}</p>
      <p
        ref={ref}
        className="figure mt-2 text-[26px] leading-none lg:text-[32px]"
        aria-label={formatInr(value)}
      >
        <motion.span>{whole}</motion.span>
        <motion.span className="text-[0.55em] text-subtle">{paise}</motion.span>
      </p>
      <p className="mt-2.5 truncate text-[12px] text-muted-foreground tabular-nums">
        {children}
      </p>
    </div>
  );
}

/** Spend going down is good news (green); up stays neutral, because spending
 * is never red here. Red is kept for a budget cap being crossed. */
function Change({ pct }: { pct: number }) {
  const down = pct < 0;
  return (
    <span className={down ? 'text-positive' : undefined}>
      {down ? '↓' : '↑'} {formatNumber(Math.abs(pct), 0)}% vs previous period
    </span>
  );
}

/**
 * Neutral transfers and unclassified inflows sit under the row as a footnote,
 * never inside the main numbers. Unclassified money is the one thing here that
 * needs the user, so it's the one brass link.
 */
function KeptAside({
  neutralOut,
  neutralIn,
  neutralCount,
  settled,
  unclassifiedIn,
  unclassifiedCount,
  rows,
}: {
  neutralOut: number;
  neutralIn: number;
  neutralCount: number;
  settled: number;
  unclassifiedIn: number;
  unclassifiedCount: number;
  rows: ReturnType<typeof useDateFilteredRows>;
}) {
  const router = useRouter();
  const pinIds = useTableStore((s) => s.pinIds);
  if (neutralCount === 0 && unclassifiedCount === 0 && settled === 0) return null;

  const sortUnclassified = () => {
    pinIds(
      rows.filter((row) => bucketOf(row) === 'unclassified').map((row) => row.id),
      'that came in unclassified',
    );
    router.push('/dashboard/transactions');
  };

  return (
    <p className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 px-1 text-[12px] text-subtle tabular-nums">
      <span>Kept aside:</span>
      {neutralCount > 0 && (
        <span>
          {compact(neutralOut)} to and {compact(neutralIn)} from people (
          {plural(neutralCount, 'transfer')})
        </span>
      )}
      {settled > 0 && <span>{compact(settled)} spent on others&rsquo; behalf, settled</span>}
      {unclassifiedCount > 0 && (
        <button
          type="button"
          onClick={sortUnclassified}
          className="pressable group inline-flex items-center gap-1 rounded-sm text-accent hover:text-accent/80"
        >
          {compact(unclassifiedIn)} came in unclassified ({unclassifiedCount}), sort these
          <ArrowRight
            aria-hidden
            className="size-3 transition-transform duration-[var(--duration-quick)] ease-[var(--ease-smooth-out)] group-hover:translate-x-0.5"
          />
        </button>
      )}
    </p>
  );
}

/**
 * Tweens to a new value when it changes (a copilot correction landing), and
 * tints the figure brass for a moment so the eye finds what moved. First
 * render shows the value as-is: numbers you open the page to are not a show.
 * Both run outside React (a MotionValue and WAAPI), so nothing re-renders.
 */
function useLiveNumber(target: number) {
  const reduced = useReducedMotion();
  const ref = useRef<HTMLParagraphElement>(null);
  const value = useMotionValue(target);
  const whole = useTransform(value, (v) => {
    const rupees = formatNumber(Math.abs(v)).split('.')[0];
    return `${v < 0 ? '−' : ''}₹${rupees}`;
  });
  const paise = useTransform(value, (v) => `.${formatNumber(Math.abs(v)).split('.')[1]}`);

  useEffect(() => {
    if (value.get() === target) return;
    ref.current?.animate(
      [{ color: 'var(--brass)' }, { color: 'var(--brass)', offset: 0.3 }, {}],
      { duration: reduced ? 0 : 900, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
    );
    if (reduced) {
      value.jump(target);
      return;
    }
    const controls = animate(value, target, {
      duration: DURATION_BASE / 1000,
      ease: EASE,
    });
    return () => controls.stop();
  }, [target, reduced, value]);

  return { ref, whole, paise };
}

function compact(value: number): string {
  return `₹${formatNumber(value, 0)}`;
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}
