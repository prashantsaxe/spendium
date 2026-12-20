'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, Check } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useOpenInLedger } from '@/components/overview/panel';
import { SettleCard } from '@/components/review/settle-card';
import { VendorCard, type Answer } from '@/components/review/vendor-card';
import type { Transaction } from '@/db/schema';
import { useTransactionEdits } from '@/hooks/use-transaction-edits';
import { isSmallUpiDebit } from '@/lib/categories';
import { buttonVariants } from '@/components/ui/button';
import { formatInr } from '@/lib/format';
import { DURATION_FAST, EASE } from '@/lib/motion';
import { normalizeMatchKey } from '@/lib/parse-statement';
import { buildReviewQueue, type VendorGroup } from '@/lib/review-queue';
import { suggestSettlements } from '@/lib/settlements';
import { useAppStore } from '@/store/use-app-store';
import { useReviewStore, useSettlementDismissals } from '@/store/use-review-store';
import { Skeleton } from './screen-states';

const SAVED_HOLD_MS = 1600;
const MAX_SETTLE_CARDS = 5;

/** Small UPI payments with no category at all (unmarked): the Daily Expenses sweep. */
function dailyCandidates(rows: readonly Transaction[]): Transaction[] {
  return rows.filter(
    (row) =>
      !row.settlementId &&
      row.category !== 'Daily Expenses' &&
      isSmallUpiDebit(row) &&
      (row.category === null || row.category === 'Unknown'),
  );
}

/**
 * Review: the questions Spendium can't answer alone, one card per vendor,
 * biggest first. Each answer is saved as a rule and applied to every
 * matching payment at once. Covers the whole history, not the picked date
 * range: open questions don't stop existing outside the range.
 *
 * An answered card stays for a moment to confirm what happened, then folds
 * away; the queue below closes the gap.
 */
export function ReviewScreen() {
  const hydrated = useAppStore((s) => s.hydrated);
  const transactions = useAppStore((s) => s.transactions);
  const rules = useAppStore((s) => s.rules);
  const skipped = useReviewStore((s) => s.skipped);
  const skip = useReviewStore((s) => s.skip);
  const unskipAll = useReviewStore((s) => s.unskipAll);
  const open = useOpenInLedger();
  const dismissed = useSettlementDismissals((s) => s.dismissed);
  const dismiss = useSettlementDismissals((s) => s.dismiss);

  const byId = useMemo(() => new Map(transactions.map((row) => [row.id, row])), [transactions]);
  const settleSuggestions = useMemo(() => {
    // Credits from people with an "always ask" rule are the likeliest covers.
    const askPatterns = rules
      .filter((rule) => rule.mode === 'ask' && rule.direction !== 'debit')
      .map((rule) => rule.vendorPattern);
    const prefer = new Set(
      transactions
        .filter(
          (row) =>
            row.type === 'credit' &&
            askPatterns.some((p) => normalizeMatchKey(row.particulars).includes(p)),
        )
        .map((row) => row.id),
    );
    return suggestSettlements(transactions, new Set(dismissed), prefer);
  }, [transactions, rules, dismissed]);
  const daily = useMemo(() => dailyCandidates(transactions), [transactions]);

  const queue = useMemo(() => buildReviewQueue(transactions, rules), [transactions, rules]);
  // Answered groups leave the queue as soon as the store updates; keep a
  // snapshot on screen while the "Saved" confirmation shows.
  const [answered, setAnswered] = useState<Map<string, { group: VendorGroup; answer: Answer }>>(new Map());
  const [doneCount, setDoneCount] = useState(0);

  const live = queue.vendors.filter((g) => !skipped.has(g.pattern) && !answered.has(g.pattern));
  const shown = [...live, ...[...answered.values()].map((a) => a.group)].sort(
    (a, b) => b.total - a.total || a.vendor.localeCompare(b.vendor),
  );
  const skippedHere = queue.vendors.filter((g) => skipped.has(g.pattern)).length;
  const finished = doneCount + answered.size;
  const total = finished + live.length + skippedHere;

  const onAnswered = (group: VendorGroup, answer: Answer) => {
    setAnswered((m) => new Map(m).set(group.pattern, { group, answer }));
    setTimeout(() => {
      setAnswered((m) => {
        const next = new Map(m);
        next.delete(group.pattern);
        return next;
      });
      setDoneCount((n) => n + 1);
    }, SAVED_HOLD_MS);
  };

  if (!hydrated) return <Skeleton className="h-[480px]" />;

  return (
    <div className="mx-auto max-w-3xl">
      <header className="mb-5">
        {total > 0 ? (
          <>
            <p className="text-[14px]">
              {live.length > 0 ? (
                <>
                  <span className="tabular-nums">{live.length}</span>{' '}
                  {live.length === 1 ? 'vendor needs' : 'vendors need'} you.{' '}
                  <span className="text-muted-foreground">
                    Answer once and it becomes a rule, so the next statement sorts itself.
                  </span>
                </>
              ) : (
                <span className="text-muted-foreground">That&rsquo;s every vendor for now.</span>
              )}
            </p>
            <div className="mt-3 flex items-center gap-3">
              <div aria-hidden className="h-1 flex-1 overflow-hidden rounded-full bg-raised">
                <div
                  className="h-full rounded-full bg-series transition-[width] duration-[var(--duration-slow)] ease-[var(--ease-smooth-out)]"
                  style={{ width: `${total ? (finished / total) * 100 : 0}%` }}
                />
              </div>
              <span className="text-[12px] text-muted-foreground tabular-nums">
                {finished} of {total} answered
              </span>
            </div>
          </>
        ) : null}
      </header>

      {settleSuggestions.length > 0 && (
        <section className="mb-6" aria-label="Money that passed through you">
          <h2 className="mb-2 text-[13px] text-muted-foreground">
            Money that passed through you
            <span className="ml-2 tabular-nums">{settleSuggestions.length}</span>
          </h2>
          <ol className="flex flex-col gap-3">
            {settleSuggestions.slice(0, MAX_SETTLE_CARDS).map((suggestion) => (
              <li key={suggestion.creditId}>
                <SettleCard suggestion={suggestion} byId={byId} onDismiss={dismiss} />
              </li>
            ))}
          </ol>
        </section>
      )}

      {daily.length > 0 && <DailySweep rows={daily} />}

      {shown.length > 0 ? (
        <ol className="flex flex-col">
          <AnimatePresence initial={false}>
            {shown.map((group) => (
              <motion.li
                key={group.pattern}
                layout="position"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, height: 0, marginBottom: 0, transition: { duration: DURATION_FAST / 1000 * 1.6, ease: EASE } }}
                transition={{ duration: 0.25, ease: EASE }}
                className="mb-3 overflow-hidden"
              >
                <VendorCard
                  group={group}
                  answer={answered.get(group.pattern)?.answer ?? null}
                  onAnswered={onAnswered}
                  onSkip={(g) => skip(g.pattern)}
                  onUndone={() => setDoneCount((n) => Math.max(0, n - 1))}
                />
              </motion.li>
            ))}
          </AnimatePresence>
        </ol>
      ) : settleSuggestions.length === 0 && daily.length === 0 ? (
        <AllCaughtUp answered={finished} />
      ) : null}

      {(skippedHere > 0 || queue.overflow > 0) && (
        <p className="mt-1 mb-6 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-muted-foreground">
          {queue.overflow > 0 && (
            <span>
              {queue.overflow} more {queue.overflow === 1 ? 'vendor' : 'vendors'} will appear as you answer these.
            </span>
          )}
          {skippedHere > 0 && (
            <button type="button" onClick={unskipAll} className="text-foreground hover:underline">
              Show {skippedHere} skipped
            </button>
          )}
        </p>
      )}

      {queue.oneOffs.length > 0 && (
        <section className="mt-8 rounded-lg border border-dashed border-border-strong px-4 py-4 lg:px-5">
          <h3 className="text-[14px] font-medium">
            {queue.oneOffs.length} one-off {queue.oneOffs.length === 1 ? 'payment' : 'payments'}
            <span className="ml-2 font-normal text-muted-foreground tabular-nums">{formatInr(queue.oneOffTotal)}</span>
          </h3>
          <p className="mt-1 max-w-xl text-[13px] text-muted-foreground">
            Too small or rare to make a rule from. These are often a trip or split bills: select them in
            Transactions, by date or all at once, and set one category.
          </p>
          <button
            type="button"
            onClick={() => open.ids(queue.oneOffs.map((row) => row.id), 'to sort by hand')}
            className={`${buttonVariants({ variant: 'outline' })} pressable mt-3`}
          >
            Sort them in Transactions
            <ArrowRight className="size-3.5" />
          </button>
        </section>
      )}
    </div>
  );
}

/** One tap for the pile of ₹20–₹100 UPI payments to strangers. */
function DailySweep({ rows }: { rows: Transaction[] }) {
  const edit = useTransactionEdits();
  const open = useOpenInLedger();
  const total = rows.reduce((sum, row) => sum + row.amount, 0);
  return (
    <section className="mb-6 rounded-lg border border-border bg-surface px-4 py-4 lg:px-5">
      <h3 className="text-[14px] font-medium">
        {rows.length} small UPI {rows.length === 1 ? 'payment' : 'payments'}
        <span className="ml-2 font-normal text-muted-foreground tabular-nums">{formatInr(total)}</span>
      </h3>
      <p className="mt-1 max-w-xl text-[13px] text-muted-foreground">
        Autos, snacks, odd errands: each to someone different, so no rule fits. File them under Daily Expenses and
        they count as spending without needing you. You can still re-label any of them later, or ask the copilot
        (&ldquo;payments under 40 on weekdays are transport&rdquo;).
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={edit.isPending}
          onClick={() =>
            edit.mutate({
              body: { ids: rows.map((row) => row.id), category: 'Daily Expenses' },
              message: `${rows.length} payments filed under Daily Expenses`,
            })
          }
          className={`${buttonVariants({ variant: 'secondary' })} pressable border border-border-strong`}
        >
          File as Daily Expenses
        </button>
        <button
          type="button"
          onClick={() => open.ids(rows.map((row) => row.id), 'small UPI payments')}
          className={`${buttonVariants({ variant: 'ghost' })} pressable text-muted-foreground`}
        >
          Look first
        </button>
      </div>
    </section>
  );
}

function AllCaughtUp({ answered }: { answered: number }) {
  return (
    <section className="flex flex-col items-center rounded-lg border border-border bg-surface px-6 py-12 text-center">
      <span className="mb-4 grid size-10 place-items-center rounded-full bg-series/15 text-series">
        <Check className="size-4.5" strokeWidth={2.4} />
      </span>
      <h2 className="page-title text-[24px]">Nothing needs you</h2>
      <p className="mt-1.5 max-w-sm text-[13px] text-muted-foreground">
        {answered > 0
          ? `${answered} ${answered === 1 ? 'vendor' : 'vendors'} answered. Spendium will sort them on its own from now on.`
          : 'Every vendor worth a rule is sorted. New questions show up here after your next upload.'}
      </p>
      <Link href="/dashboard" className={`${buttonVariants({ variant: 'outline' })} pressable mt-5`}>
        Back to overview
      </Link>
    </section>
  );
}
