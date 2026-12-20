'use client';

import { ArrowRight } from 'lucide-react';
import { useMemo } from 'react';
import { CategoryDot } from '@/components/category-label';
import { computeHabits, computeSmallPayments } from '@/lib/dashboard';
import { formatInrWhole, formatNumber } from '@/lib/format';
import { useDateFilteredRows } from '@/store/use-dashboard-store';
import { Panel, useOpenInLedger } from './panel';

/**
 * Places you pay again and again, with what one visit usually costs. This is
 * where money leaks quietly: nothing here is big on its own, so a ranking by
 * total never shows it. (Totals per vendor live inside each category.)
 */
export function Habits() {
  const rows = useDateFilteredRows();
  const habits = useMemo(() => computeHabits(rows), [rows]);
  const small = useMemo(() => computeSmallPayments(rows), [rows]);
  const open = useOpenInLedger();

  return (
    <Panel title="Habits" action={<span className="text-[12px] text-muted-foreground">Paid 3+ times</span>}>
      {habits.length === 0 ? (
        <p className="py-6 text-[13px] text-muted-foreground">
          Nothing paid three or more times in this range.
        </p>
      ) : (
        <ol className="-mx-2 flex flex-col">
          {habits.map((habit) => (
            <li key={habit.vendor}>
              <button
                type="button"
                onClick={() => open.ids(habit.ids, `paid to ${habit.vendor}`)}
                title="Open these payments in Transactions"
                className="grid w-full cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 rounded-md px-2 py-2.5 text-left transition-colors duration-[var(--duration-quick)] hover:bg-raised"
              >
                <span className="min-w-0">
                  <span className="flex items-center gap-2 text-[13px]">
                    <span className="truncate">{habit.vendor}</span>
                    <CategoryDot category={habit.category} className="size-1.5" />
                  </span>
                  <span className="block text-[12px] text-muted-foreground tabular-nums">
                    {habit.count}× · about {formatInrWhole(habit.typical)} each
                  </span>
                </span>
                <span className="text-right text-[13px] tabular-nums">{formatInrWhole(habit.total)}</span>
              </button>
            </li>
          ))}
        </ol>
      )}

      {small.count > 0 && (
        <button
          type="button"
          onClick={() => open.ids(small.ids, `under ₹${small.threshold}`)}
          className="group mt-auto flex cursor-pointer items-baseline justify-between gap-3 border-t border-border pt-3 text-left"
        >
          <span className="text-[13px]">
            <span className="tabular-nums">{small.count}</span> payments under ₹{small.threshold}
            <span className="block text-[12px] text-muted-foreground">
              {formatNumber(small.shareOfPayments * 100, 0)}% of all payments, the easiest to miss
            </span>
          </span>
          <span className="flex shrink-0 items-center gap-1 text-[13px] tabular-nums">
            {formatInrWhole(small.total)}
            <ArrowRight
              aria-hidden
              className="size-3 text-subtle transition-transform duration-[var(--duration-quick)] ease-[var(--ease-smooth-out)] group-hover:translate-x-0.5 group-hover:text-foreground"
            />
          </span>
        </button>
      )}
    </Panel>
  );
}
