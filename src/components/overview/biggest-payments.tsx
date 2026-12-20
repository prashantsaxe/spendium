'use client';

import { ArrowRight } from 'lucide-react';
import { useMemo } from 'react';
import { CategoryLabel } from '@/components/category-label';
import { bucketOf, computeBiggestPayments, computeKpis } from '@/lib/dashboard';
import { formatDay, formatInrWhole, formatNumber } from '@/lib/format';
import { prettyVendor } from '@/lib/vendor';
import { useDateFilteredRows } from '@/store/use-dashboard-store';
import { Panel, PanelEmpty, useOpenInLedger } from './panel';

/**
 * The few single payments that moved the total most. One big payment is the
 * quickest thing to check ("was that right?"), and it's the answer to "what
 * happened that week" that a daily chart only hinted at. Each row opens that
 * payment in Transactions.
 */
export function BiggestPayments() {
  const rows = useDateFilteredRows();
  const top = useMemo(() => computeBiggestPayments(rows, 5), [rows]);
  const total = useMemo(() => computeKpis(rows).spentGross, [rows]);
  const spentIds = useMemo(() => rows.filter((r) => bucketOf(r) === 'spent').map((r) => r.id), [rows]);
  const open = useOpenInLedger();

  return (
    <Panel
      title="Biggest payments"
      className="mt-4 lg:mt-5"
      action={
        top.length > 0 && (
          <button
            type="button"
            onClick={() => open.largest(spentIds)}
            className="group flex cursor-pointer items-center gap-1 text-[13px] text-muted-foreground transition-colors hover:text-foreground"
          >
            See all by size
            <ArrowRight
              aria-hidden
              className="size-3 transition-transform duration-[var(--duration-quick)] ease-[var(--ease-smooth-out)] group-hover:translate-x-0.5"
            />
          </button>
        )
      }
    >
      {top.length === 0 ? (
        <PanelEmpty>No spending in this range.</PanelEmpty>
      ) : (
        <ol className="-mx-2 flex flex-col">
          {top.map((row) => {
            const vendor = prettyVendor(row.particulars);
            const share = total > 0 ? row.amount / total : 0;
            return (
              <li key={row.id}>
                <button
                  type="button"
                  onClick={() => open.ids([row.id], `payment to ${vendor}`)}
                  title={row.particulars}
                  className="grid w-full cursor-pointer grid-cols-[3.25rem_minmax(0,1fr)_auto] items-center gap-x-3 rounded-md px-2 py-2.5 text-left text-[13px] transition-colors duration-[var(--duration-quick)] hover:bg-raised sm:grid-cols-[3.25rem_minmax(7rem,14rem)_minmax(0,1fr)_5rem_3.25rem]"
                >
                  <span className="text-[12px] text-muted-foreground tabular-nums">{formatDay(row.date)}</span>
                  <span className="truncate">{vendor}</span>
                  <span className="hidden min-w-0 text-muted-foreground sm:block">
                    {row.category && <CategoryLabel category={row.category} className="text-[12px]" />}
                  </span>
                  <span className="text-right tabular-nums">{formatInrWhole(row.amount)}</span>
                  <span className="hidden text-right text-[12px] text-muted-foreground tabular-nums sm:block">
                    {formatNumber(share * 100, share < 0.1 ? 1 : 0)}%
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      )}
    </Panel>
  );
}
