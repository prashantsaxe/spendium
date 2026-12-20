'use client';

import { Handshake } from 'lucide-react';
import { useMemo } from 'react';
import { Button } from '@/components/ui/button';
import type { Transaction } from '@/db/schema';
import { settle } from '@/hooks/use-transaction-edits';
import { formatInr } from '@/lib/format';
import { useAppStore } from '@/store/use-app-store';

/** Marks a row that is part of a settlement (kept out of spending and income). */
export function SettledChip({ className }: { className?: string }) {
  return (
    <span
      title="Settled: money that passed through you, kept out of spending and income"
      className={`inline-flex h-5 shrink-0 items-center gap-1 rounded-full bg-raised px-2 text-[11px] text-muted-foreground ${className ?? ''}`}
    >
      <Handshake className="size-3" strokeWidth={1.8} aria-hidden />
      Settled
    </span>
  );
}

/** In the expanded row: what the settlement holds, and the ways out of it. */
export function SettlementDetail({ txn }: { txn: Transaction }) {
  const transactions = useAppStore((s) => s.transactions);
  const group = useMemo(
    () => (txn.settlementId ? transactions.filter((row) => row.settlementId === txn.settlementId) : []),
    [transactions, txn.settlementId],
  );
  if (!txn.settlementId || group.length === 0) return null;
  const sum = (type: string) => group.filter((r) => r.type === type).reduce((s, r) => s + r.amount, 0);
  const credits = sum('credit');
  const debits = sum('debit');
  const leftover = credits - debits;
  const sameSide = group.filter((r) => r.type === txn.type).length;
  const id = txn.settlementId;

  return (
    <div className="space-y-1.5">
      <p className="text-[12px] text-muted-foreground">Settlement</p>
      <p className="text-[13px]">
        {formatInr(credits)} in, {formatInr(debits)} out across {group.length} payments.{' '}
        <span className="text-muted-foreground">
          {Math.abs(leftover) < 0.01
            ? 'They cancel out.'
            : leftover > 0
              ? `${formatInr(leftover)} of the money in still counts.`
              : `${formatInr(-leftover)} wasn’t covered and still counts as spending.`}
        </span>
      </p>
      <div className="flex flex-wrap gap-2 pt-1">
        {group.length > 2 && sameSide > 1 && (
          <Button
            variant="outline"
            size="sm"
            className="border-border bg-surface"
            onClick={() =>
              settle({ kind: 'update', settlementId: id, removeIds: [txn.id] }, 'Taken out of the settlement')
            }
          >
            Take this one out
          </Button>
        )}
        <Button
          variant="ghost"
          size="sm"
          className="text-muted-foreground"
          onClick={() => settle({ kind: 'dissolve', settlementId: id }, 'Settlement undone')}
        >
          Unsettle all {group.length}
        </Button>
      </div>
    </div>
  );
}
