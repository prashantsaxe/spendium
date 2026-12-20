'use client';

import { ArrowDownLeft, ArrowUpRight, Handshake } from 'lucide-react';
import { useState } from 'react';
import { cn } from 'cn';
import { Money } from '@/components/money';
import { buttonVariants } from '@/components/ui/button';
import type { Transaction } from '@/db/schema';
import { settle } from '@/hooks/use-transaction-edits';
import { formatDay, formatInr } from '@/lib/format';
import type { SettlementSuggestion } from '@/lib/settlements';
import { prettyVendor } from '@/lib/vendor';

/**
 * "Did this money cover those payments?" One credit and the debits that
 * add up to it. Settling keeps all of them out of spending and income.
 */
export function SettleCard({
  suggestion,
  byId,
  onDismiss,
}: {
  suggestion: SettlementSuggestion;
  byId: ReadonlyMap<string, Transaction>;
  onDismiss: (creditId: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const credit = byId.get(suggestion.creditId);
  const debits = suggestion.debitIds.map((id) => byId.get(id)).filter((r): r is Transaction => !!r);
  if (!credit || debits.length === 0) return null;
  const from = prettyVendor(credit.particulars);

  const confirm = async () => {
    setBusy(true);
    await settle(
      { kind: 'create', ids: [credit.id, ...debits.map((d) => d.id)] },
      `Settled ${formatInr(credit.amount)} from ${from}`,
    );
    setBusy(false);
  };

  return (
    <article className="rounded-lg border border-accent/25 bg-surface px-4 py-4 lg:px-5">
      <div className="flex items-start gap-3">
        <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full bg-accent-soft text-accent">
          <Handshake className="size-3.5" strokeWidth={2} />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="text-[14px]">
            <span className="font-medium">{formatInr(credit.amount)}</span> from{' '}
            <span className="font-medium">{from}</span> looks like it paid for{' '}
            {debits.length === 1 ? 'a payment' : `${debits.length} payments`} you made
          </h3>
          <p className="mt-0.5 text-[12px] text-muted-foreground">
            Settle them and none of it counts as your spending or income.
            {suggestion.difference !== 0 && ` (${formatInr(Math.abs(suggestion.difference))} apart, rounding.)`}
          </p>
          <ul className="mt-3 divide-y divide-border rounded-md border border-border bg-background/50">
            {[credit, ...debits].map((row) => (
              <li key={row.id} className="grid grid-cols-[1rem_3.25rem_minmax(0,1fr)_auto] items-center gap-3 px-3 py-2">
                {row.type === 'credit' ? (
                  <ArrowDownLeft className="size-3.5 text-positive" aria-label="Money in" />
                ) : (
                  <ArrowUpRight className="size-3.5 text-subtle" aria-label="Money out" />
                )}
                <span className="text-[12px] text-muted-foreground tabular-nums">{formatDay(row.date)}</span>
                <span className="truncate text-[13px]" title={row.particulars}>
                  {prettyVendor(row.particulars)}
                </span>
                <Money amount={row.amount} type={row.type} className="text-[12px]" />
              </li>
            ))}
          </ul>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={confirm}
              className={cn(buttonVariants({ variant: 'secondary' }), 'pressable border border-border-strong')}
            >
              Yes, settle these
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => onDismiss(credit.id)}
              className={cn(buttonVariants({ variant: 'ghost' }), 'pressable text-muted-foreground')}
            >
              Not related
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}
