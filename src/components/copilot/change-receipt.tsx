'use client';

import { Check, Undo2 } from 'lucide-react';
import { useState } from 'react';
import { CategoryLabel } from '@/components/category-label';
import { undoChanges } from '@/hooks/use-transaction-edits';
import type { UndoRequest } from '@/lib/change-diff';
import { notify } from '@/lib/toast';
import type { ChatReceipt } from '@/store/use-chat-store';
import { useShowRows } from './result-rows';

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * "What changed", stated from the data, not the model's prose: rows moved
 * per category, rows flagged or cleared, rules saved. Undo is offered only
 * for the latest change in this session, and only when no rule was saved
 * (a saved rule can't be removed until there's a rules API).
 */
export function ChangeReceipt({
  receipt,
  undo,
  onUndone,
}: {
  receipt: ChatReceipt;
  undo: UndoRequest[] | null;
  onUndone: () => void;
}) {
  const showRows = useShowRows();
  const [state, setState] = useState<'idle' | 'undoing' | 'undone'>('idle');
  const { summary } = receipt;

  const lines: React.ReactNode[] = [];
  for (const moved of summary.movedTo) {
    lines.push(
      <span key={`m-${moved.category}`} className="flex flex-wrap items-center gap-x-1.5">
        Moved {plural(moved.count, 'transaction', 'transactions')} to
        {moved.category ? <CategoryLabel category={moved.category} className="font-medium" /> : 'no category'}
      </span>,
    );
  }
  if (summary.flagged > 0) lines.push(<span key="f">Flagged {plural(summary.flagged, 'transaction', 'transactions')} for review</span>);
  if (summary.reviewed > 0) lines.push(<span key="r">Marked {plural(summary.reviewed, 'transaction', 'transactions')} as reviewed</span>);
  if (summary.settled > 0) lines.push(<span key="s">Settled {plural(summary.settled, 'transaction', 'transactions')} (kept out of spending and income)</span>);
  if (summary.unsettled > 0) lines.push(<span key="u">Took {plural(summary.unsettled, 'transaction', 'transactions')} out of a settlement</span>);
  if (summary.annotated > 0) lines.push(<span key="a">Updated notes or tags on {plural(summary.annotated, 'transaction', 'transactions')}</span>);
  for (const rule of receipt.rules) {
    lines.push(
      <span key={`rule-${rule.pattern}`} className="flex flex-wrap items-center gap-x-1.5">
        Saved a rule: <span className="font-medium">{rule.pattern}</span> →
        <CategoryLabel category={rule.category} />
      </span>,
    );
  }
  if (lines.length === 0) return null;

  return (
    <div className="mt-3 rounded-lg border border-accent/25 bg-accent-soft/60 px-3 py-2.5 text-[12.5px]">
      <div className="flex gap-2">
        <Check className="mt-0.5 size-3.5 shrink-0 text-accent" strokeWidth={2.2} />
        <div className="min-w-0 flex-1 space-y-1">{lines}</div>
      </div>
      <div className="mt-2 flex items-center gap-3 pl-5.5">
        {receipt.ids.length > 0 && (
          <button
            type="button"
            onClick={() => showRows(receipt.ids)}
            className="font-medium text-accent hover:underline"
          >
            Show {receipt.ids.length === 1 ? 'it' : 'them'}
          </button>
        )}
        {undo && state !== 'undone' && (
          <button
            type="button"
            disabled={state === 'undoing'}
            onClick={() => {
              setState('undoing');
              undoChanges(undo).then(
                () => {
                  setState('undone');
                  onUndone();
                  notify('Copilot change undone');
                },
                (error: Error) => {
                  setState('idle');
                  notify(error.message, { tone: 'error' });
                },
              );
            }}
            className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground disabled:opacity-50"
          >
            <Undo2 className="size-3.5" strokeWidth={1.8} />
            {state === 'undoing' ? 'Undoing…' : 'Undo'}
          </button>
        )}
        {state === 'undone' && <span className="text-muted-foreground">Undone</span>}
      </div>
    </div>
  );
}
