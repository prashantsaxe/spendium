'use client';

import { useRouter } from 'next/navigation';
import { useMemo } from 'react';
import { CategoryDot } from '@/components/category-label';
import { Money } from '@/components/money';
import type { Transaction } from '@/db/schema';
import { formatDay } from '@/lib/format';
import { prettyVendor } from '@/lib/vendor';
import { useAppStore } from '@/store/use-app-store';
import { useTableStore } from '@/store/use-table-store';

const MAX_ROWS = 10;

/** Opens the Transactions screen showing exactly these rows. */
export function useShowRows() {
  const router = useRouter();
  const pinIds = useTableStore((s) => s.pinIds);
  return (ids: string[]) => {
    pinIds(ids);
    router.push('/dashboard/transactions');
  };
}

/**
 * The rows behind an answer, hydrated from the store by id. The model only
 * saw sanitized text; this list shows the real rows (raw narration on
 * hover) without another request.
 */
export function ResultRows({ rowIds }: { rowIds: readonly string[] }) {
  const transactions = useAppStore((s) => s.transactions);
  const showRows = useShowRows();
  const rows = useMemo(() => {
    const byId = new Map(transactions.map((txn) => [txn.id, txn]));
    return rowIds
      .map((id) => byId.get(id))
      .filter((txn): txn is Transaction => txn !== undefined);
  }, [rowIds, transactions]);

  if (rows.length === 0) return null;
  const hidden = rows.length - MAX_ROWS;

  return (
    <div className="mt-3 overflow-hidden rounded-lg border border-border bg-background/60">
      <ul className="divide-y divide-border/70">
        {rows.slice(0, MAX_ROWS).map((txn) => (
          <li key={txn.id} className="flex items-center gap-2.5 px-3 py-2 text-[12.5px]" title={txn.particulars}>
            {txn.category && <CategoryDot category={txn.category} />}
            <span className="min-w-0 flex-1 truncate">{prettyVendor(txn.particulars)}</span>
            <span className="shrink-0 text-muted-foreground tabular-nums">{formatDay(txn.date)}</span>
            <Money amount={txn.amount} type={txn.type} className="w-[5.5rem] shrink-0 text-right" />
          </li>
        ))}
      </ul>
      <button
        type="button"
        onClick={() => showRows(rows.map((row) => row.id))}
        className="flex w-full items-center justify-between border-t border-border px-3 py-2 text-left text-[12px] text-muted-foreground transition-colors hover:bg-raised hover:text-foreground"
      >
        <span>{hidden > 0 ? `+${hidden} more` : `${rows.length} ${rows.length === 1 ? 'row' : 'rows'}`}</span>
        <span className="text-accent">View in Transactions</span>
      </button>
    </div>
  );
}
