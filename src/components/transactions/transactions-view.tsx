'use client';

import { ArrowDown, ArrowUp, ChevronDown, StickyNote, Trash, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { cn } from 'cn';
import { CategoryLabel } from '@/components/category-label';
import { CategoryPicker } from '@/components/category-picker';
import { Money } from '@/components/money';
import { Checkbox } from '@/components/ui/checkbox';
import { settle, useTransactionEdits } from '@/hooks/use-transaction-edits';
import type { CategoryType } from '@/lib/categories';
import { dateFilteredRows, matchedRulesFor } from '@/lib/dashboard';
import { countLabel, deleteWithUndo } from '@/lib/delete-with-undo';
import { formatDay } from '@/lib/format';
import {
  collectTags,
  filterTableRows,
  sortTableRows,
  totalsFor,
  type TableRow,
  type TableSortKey,
} from '@/lib/table-filters';
import { useAppStore } from '@/store/use-app-store';
import { effectiveDateRange, useDashboardStore } from '@/store/use-dashboard-store';
import { useTableStore } from '@/store/use-table-store';
import { ConfirmDelete } from './confirm-delete';
import { RowDetail } from './row-detail';
import { SettledChip } from './settlement-bits';
import { StatusMark } from './status-mark';
import { Toolbar } from './toolbar';
import { UploadsDialog } from './uploads-dialog';

/**
 * The ledger. Rows come from the live store → date range → table filters →
 * sort, all pure functions, so a copilot correction re-renders this in the
 * same tick. Desktop is a table; under 768px every row becomes a card.
 */
export function TransactionsView() {
  const transactions = useAppStore((s) => s.transactions);
  const rules = useAppStore((s) => s.rules);
  const dateMode = useDashboardStore((s) => s.dateMode);
  const customRange = useDashboardStore((s) => s.customRange);
  const monthFilter = useDashboardStore((s) => s.monthFilter);
  const filters = useTableStore((s) => s.filters);
  const sort = useTableStore((s) => s.sort);
  const selected = useTableStore((s) => s.selected);
  const setSelected = useTableStore((s) => s.setSelected);
  const clearSelected = useTableStore((s) => s.clearSelected);
  const pinned = filters.ids !== null;

  const rows = useMemo(() => {
    const range = effectiveDateRange({ dateMode, customRange }, monthFilter);
    // A pinned set (copilot answer or chart mark) ignores the date range on purpose:
    // it shows exactly the rows the answer was about.
    const scoped = pinned ? transactions : dateFilteredRows(transactions, range);
    return sortTableRows(filterTableRows(scoped, rules, filters), sort);
  }, [transactions, rules, filters, sort, dateMode, customRange, monthFilter, pinned]);

  const allTags = useMemo(() => collectTags(transactions), [transactions]);
  const totals = useMemo(() => totalsFor(rows), [rows]);
  const visibleSelected = useMemo(
    () => rows.filter((row) => selected.has(row.id)).map((row) => row.id),
    [rows, selected],
  );

  useChangedWash();

  const allChecked = rows.length > 0 && visibleSelected.length === rows.length;
  const someChecked = visibleSelected.length > 0 && !allChecked;
  const toggleAll = () =>
    allChecked ? clearSelected() : setSelected(rows.map((row) => row.id));

  return (
    <section aria-label="Transactions" className="space-y-4">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <Toolbar allTags={allTags} />
        </div>
        <UploadsDialog />
      </div>
      {pinned && <PinnedNotice count={rows.length} />}

      {rows.length === 0 ? (
        <EmptyResult hasAny={transactions.length > 0} />
      ) : (
        <div className="overflow-hidden rounded-lg border border-border bg-surface" data-ledger>
          <DesktopTable
            rows={rows}
            rules={rules}
            allChecked={allChecked}
            someChecked={someChecked}
            onToggleAll={toggleAll}
          />
          <MobileCards rows={rows} rules={rules} />
          <footer className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-border px-4 py-3 text-[12.5px] text-muted-foreground tabular-nums">
            <span>
              {totals.count} {totals.count === 1 ? 'transaction' : 'transactions'}
            </span>
            <span>
              Out <Money amount={totals.debit} className="text-foreground" />
            </span>
            {totals.credit > 0 && (
              <span>
                In <Money amount={totals.credit} type="credit" />
              </span>
            )}
          </footer>
        </div>
      )}

      <BulkBar ids={visibleSelected} rows={rows} />
    </section>
  );
}

/* ── Desktop ──────────────────────────────────────────────────────────── */

function DesktopTable({
  rows,
  rules,
  allChecked,
  someChecked,
  onToggleAll,
}: {
  rows: TableRow[];
  rules: ReturnType<typeof useAppStore.getState>['rules'];
  allChecked: boolean;
  someChecked: boolean;
  onToggleAll: () => void;
}) {
  return (
    <table className="hidden w-full table-fixed border-collapse text-[13px] md:table">
      <colgroup>
        <col className="w-11" />
        <col className="w-[76px]" />
        <col />
        <col className="w-[200px] xl:w-[220px]" />
        <col className="w-[124px]" />
        <col className="w-12" />
      </colgroup>
      <thead>
        <tr className="border-b border-border text-left text-[12px] text-muted-foreground">
          <th className="h-10 pl-4">
            <Checkbox
              checked={allChecked}
              indeterminate={someChecked}
              onCheckedChange={onToggleAll}
              aria-label={allChecked ? 'Deselect all' : `Select all ${rows.length} shown`}
            />
          </th>
          <th className="font-normal">
            <SortHeader sortKey="date">Date</SortHeader>
          </th>
          <th className="font-normal">
            <SortHeader sortKey="vendor">Vendor</SortHeader>
          </th>
          <th className="px-2 font-normal">Category</th>
          <th className="pr-1 text-right font-normal">
            <SortHeader sortKey="amount" align="right">
              Amount
            </SortHeader>
          </th>
          <th>
            <span className="sr-only">Review</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <DesktopRow
            key={row.id}
            row={row}
            ruleMatched={matchedRulesFor(row, rules).length > 0}
          />
        ))}
      </tbody>
    </table>
  );
}

function DesktopRow({ row, ruleMatched }: { row: TableRow; ruleMatched: boolean }) {
  const selected = useTableStore((s) => s.selected.has(row.id));
  const toggleSelected = useTableStore((s) => s.toggleSelected);
  const expanded = useTableStore((s) => s.expandedId === row.id);
  const setExpanded = useTableStore((s) => s.setExpanded);
  const toggle = () => setExpanded(expanded ? null : row.id);

  return (
    <>
      <tr
        data-row-id={row.id}
        data-selected={selected || undefined}
        onClick={(event) => {
          const target = event.target as HTMLElement;
          // React bubbles portal clicks (picker options) through the tree;
          // only clicks physically inside this row toggle it.
          if (!event.currentTarget.contains(target)) return;
          if (target.closest('button,a,input,textarea,[role=checkbox],[role=combobox]')) return;
          toggle();
        }}
        className={cn(
          'group border-b border-border/70 transition-colors duration-100 last:border-b-0',
          'hover:bg-raised/50 data-selected:bg-accent-soft/60',
          expanded && 'bg-raised/40 hover:bg-raised/40',
        )}
      >
        <td className="py-2.5 pl-4 align-top">
          <span className="mt-0.5 block">
            <Checkbox
              checked={selected}
              onCheckedChange={() => toggleSelected(row.id)}
              aria-label={`Select ${row.vendor}`}
            />
          </span>
        </td>
        <td className="py-2.5 align-top text-muted-foreground tabular-nums">{formatDay(row.date)}</td>
        <td className="min-w-0 py-2.5 pr-3 align-top">
          <button
            type="button"
            onClick={toggle}
            aria-expanded={expanded}
            className="block w-full min-w-0 text-left outline-none focus-visible:ring-0 [&:focus-visible_.vendor]:underline"
          >
            <span className="flex min-w-0 items-center gap-2">
              <span className="vendor truncate font-medium text-foreground underline-offset-2">
                {row.vendor}
              </span>
              {row.userNotes && (
                <StickyNote aria-label="Has a note" className="size-3 shrink-0 text-subtle" strokeWidth={1.8} />
              )}
              {row.settlementId && <SettledChip />}
              {row.tags.slice(0, 2).map((tag) => (
                <span
                  key={tag}
                  className="hidden h-5 shrink-0 items-center rounded-full bg-raised px-2 text-[11px] text-muted-foreground lg:inline-flex"
                >
                  {tag}
                </span>
              ))}
            </span>
            <span className="mt-0.5 block truncate text-[12px] text-subtle" title={row.particulars}>
              {row.particulars}
            </span>
          </button>
        </td>
        <td className="px-2 py-2 align-top">
          <CategoryCell row={row} />
        </td>
        <td className="py-2.5 pr-1 text-right align-top">
          <Money amount={row.amount} type={row.type} />
        </td>
        <td className="py-1.5 pr-3 align-top">
          <RowStatus row={row} ruleMatched={ruleMatched} />
        </td>
      </tr>
      {expanded && (
        <tr className="border-b border-border/70 bg-raised/40">
          <td />
          <td colSpan={5} className="pt-1 pr-4 pb-4">
            <div className="animate-in fade-in-0 slide-in-from-top-1 duration-250 motion-reduce:animate-none">
              <RowDetail txn={row} />
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

function SortHeader({
  sortKey,
  align = 'left',
  children,
}: {
  sortKey: TableSortKey;
  align?: 'left' | 'right';
  children: React.ReactNode;
}) {
  const sort = useTableStore((s) => s.sort);
  const setSort = useTableStore((s) => s.setSort);
  const active = sort.key === sortKey;
  const Arrow = sort.dir === 'asc' ? ArrowUp : ArrowDown;
  return (
    <button
      type="button"
      onClick={() =>
        setSort({
          key: sortKey,
          dir: active ? (sort.dir === 'asc' ? 'desc' : 'asc') : sortKey === 'vendor' ? 'asc' : 'desc',
        })
      }
      aria-label={`Sort by ${String(children).toLowerCase()}`}
      className={cn(
        'inline-flex h-7 items-center gap-1 rounded px-0 transition-colors hover:text-foreground',
        active && 'text-foreground',
        align === 'right' && 'flex-row-reverse',
      )}
    >
      {children}
      <Arrow className={cn('size-3', !active && 'opacity-0')} strokeWidth={2} />
    </button>
  );
}

/* ── Shared cells ─────────────────────────────────────────────────────── */

function CategoryCell({ row }: { row: TableRow }) {
  const edit = useTransactionEdits();
  const unknown = row.category === null || row.category === 'Unknown';
  const onSelect = (category: CategoryType) =>
    edit.mutate({
      body: { ids: [row.id], category },
      message: `${row.vendor} → ${category}`,
    });

  return (
    <CategoryPicker
      value={row.category}
      onSelect={onSelect}
      triggerLabel={`Category for ${row.vendor}: ${row.category ?? 'none'}. Change`}
      triggerClassName={cn(
        'group/cat inline-flex h-8 w-full max-w-full items-center justify-between gap-2 rounded-md px-2 text-left outline-none transition-colors duration-150 hover:bg-raised focus-visible:ring-3 focus-visible:ring-ring/50 aria-expanded:bg-raised',
      )}
    >
      {unknown ? (
        <span className="truncate text-accent">Choose category</span>
      ) : (
        <span className="flex min-w-0 flex-col">
          <CategoryLabel category={row.category!} />
          {row.review === 'suggested' && (
            <span className="pl-4 text-[11px] leading-tight text-subtle">Suggested</span>
          )}
        </span>
      )}
      <ChevronDown
        className="size-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover/cat:opacity-100 group-aria-expanded/cat:opacity-100"
        strokeWidth={1.8}
      />
    </CategoryPicker>
  );
}

function RowStatus({ row, ruleMatched }: { row: TableRow; ruleMatched: boolean }) {
  const edit = useTransactionEdits();
  return (
    <StatusMark
      state={row.review}
      ruleMatched={ruleMatched}
      confirming={edit.isPending}
      onConfirm={() =>
        edit.mutate({
          body: { ids: [row.id], isClarificationNeeded: false },
          message: `${row.vendor} confirmed as ${row.category}`,
        })
      }
    />
  );
}

/* ── Mobile ───────────────────────────────────────────────────────────── */

function MobileCards({
  rows,
  rules,
}: {
  rows: TableRow[];
  rules: ReturnType<typeof useAppStore.getState>['rules'];
}) {
  return (
    <ul className="divide-y divide-border/70 md:hidden">
      {rows.map((row) => (
        <MobileCard key={row.id} row={row} ruleMatched={matchedRulesFor(row, rules).length > 0} />
      ))}
    </ul>
  );
}

function MobileCard({ row, ruleMatched }: { row: TableRow; ruleMatched: boolean }) {
  const selected = useTableStore((s) => s.selected.has(row.id));
  const toggleSelected = useTableStore((s) => s.toggleSelected);
  const expanded = useTableStore((s) => s.expandedId === row.id);
  const setExpanded = useTableStore((s) => s.setExpanded);
  const unknown = row.category === null || row.category === 'Unknown';

  return (
    <li
      data-row-id={row.id}
      data-selected={selected || undefined}
      className={cn('px-3 py-3 data-selected:bg-accent-soft/60', expanded && 'bg-raised/40')}
    >
      <div className="flex items-start gap-3">
        <span className="pt-0.5">
          <Checkbox
            checked={selected}
            onCheckedChange={() => toggleSelected(row.id)}
            aria-label={`Select ${row.vendor}`}
          />
        </span>
        <button
          type="button"
          onClick={() => setExpanded(expanded ? null : row.id)}
          aria-expanded={expanded}
          className="min-w-0 flex-1 text-left outline-none"
        >
          <span className="flex items-baseline justify-between gap-3">
            <span className="truncate text-[14px] font-medium">{row.vendor}</span>
            <Money amount={row.amount} type={row.type} className="text-[14px]" />
          </span>
          <span className="mt-1 flex items-center gap-2 text-[12px] text-muted-foreground">
            <span className="tabular-nums">{formatDay(row.date)}</span>
            <span aria-hidden>·</span>
            {unknown ? (
              <span className="text-accent">Needs a category</span>
            ) : (
              <CategoryLabel category={row.category!} className="min-w-0" />
            )}
            {row.review === 'suggested' && <span className="text-subtle">· suggested</span>}
            {row.settlementId && <SettledChip />}
          </span>
        </button>
        {(row.review !== 'applied' || ruleMatched) && (
          <RowStatus row={row} ruleMatched={ruleMatched} />
        )}
      </div>
      {expanded && (
        <div className="mt-3 space-y-4 pl-7 animate-in fade-in-0 slide-in-from-top-1 duration-250 motion-reduce:animate-none">
          <div className="space-y-1.5">
            <p className="text-[12px] text-muted-foreground">Category</p>
            <div className="rounded-md border border-border bg-background">
              <CategoryCell row={row} />
            </div>
          </div>
          <RowDetail txn={row} />
        </div>
      )}
    </li>
  );
}

/* ── Bulk actions ─────────────────────────────────────────────────────── */

function BulkBar({ ids, rows }: { ids: string[]; rows: TableRow[] }) {
  const clearSelected = useTableStore((s) => s.clearSelected);
  const edit = useTransactionEdits();
  const open = ids.length > 0;
  const flaggedIds = useMemo(() => {
    const set = new Set(ids);
    return rows.filter((row) => set.has(row.id) && row.isClarificationNeeded).map((row) => row.id);
  }, [ids, rows]);
  const n = ids.length;
  const [confirming, setConfirming] = useState(false);
  const picked = useMemo(() => {
    const set = new Set(ids);
    return rows.filter((row) => set.has(row.id));
  }, [ids, rows]);
  // Settle: money in and money out, none already settled. Unsettle: any settled.
  const canSettle =
    picked.some((r) => r.type === 'credit') &&
    picked.some((r) => r.type === 'debit') &&
    picked.every((r) => !r.settlementId);
  const settledPicked = picked.filter((r) => r.settlementId);
  const unsettle = async () => {
    const all = useAppStore.getState().transactions;
    const bySettlement = new Map<string, string[]>();
    for (const row of settledPicked) {
      bySettlement.set(row.settlementId!, [...(bySettlement.get(row.settlementId!) ?? []), row.id]);
    }
    for (const [settlementId, removeIds] of bySettlement) {
      const size = all.filter((r) => r.settlementId === settlementId).length;
      // Leaving fewer than two rows (or one side empty) means no settlement left.
      const rest = all.filter((r) => r.settlementId === settlementId && !removeIds.includes(r.id));
      const viable = rest.some((r) => r.type === 'credit') && rest.some((r) => r.type === 'debit');
      await settle(
        viable && removeIds.length < size
          ? { kind: 'update', settlementId, removeIds }
          : { kind: 'dissolve', settlementId },
        `${countLabel(removeIds.length)} unsettled`,
      );
    }
    clearSelected();
  };
  const remove = () => deleteWithUndo({ ids, title: `${countLabel(n)} deleted` });

  return (
    <div
      aria-hidden={!open}
      inert={!open}
      className={cn(
        'pointer-events-none sticky bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-20 flex justify-center lg:bottom-6',
      )}
    >
      <div
        role="toolbar"
        aria-label="Bulk actions"
        className={cn(
          'pointer-events-auto flex items-center gap-1 rounded-xl border border-border-strong bg-popover p-1.5 pl-3.5 shadow-(--shadow-float)',
          'transition-[translate,opacity,scale] duration-250 ease-smooth motion-reduce:transition-opacity',
          open ? 'translate-y-0 opacity-100' : 'translate-y-3 scale-[0.98] opacity-0 duration-150',
        )}
      >
        <span className="mr-2 text-[13px] tabular-nums">
          <span className="font-medium">{n}</span> selected
        </span>
        <CategoryPicker
          value={null}
          align="center"
          triggerLabel="Categorise selected"
          onSelect={(category) =>
            edit.mutate(
              {
                body: { ids, category },
                message: `${n} ${n === 1 ? 'transaction' : 'transactions'} → ${category}`,
              },
              { onSuccess: clearSelected },
            )
          }
          triggerClassName="pressable inline-flex h-8 items-center gap-1.5 rounded-md bg-accent px-3 text-[13px] font-medium text-accent-foreground outline-none transition-colors hover:bg-accent/90 focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          Categorise
          <ChevronDown className="size-3.5" strokeWidth={2} />
        </CategoryPicker>
        {flaggedIds.length > 0 && (
          <button
            type="button"
            onClick={() =>
              edit.mutate(
                {
                  body: { ids: flaggedIds, isClarificationNeeded: false },
                  message: `${flaggedIds.length} marked as reviewed`,
                },
                { onSuccess: clearSelected },
              )
            }
            className="pressable h-8 rounded-md px-3 text-[13px] text-foreground transition-colors hover:bg-raised"
          >
            Mark reviewed
          </button>
        )}
        {canSettle && (
          <button
            type="button"
            title="Money that passed through you: counts as neither spending nor income"
            onClick={() =>
              settle({ kind: 'create', ids }, `${countLabel(n)} settled`).then(clearSelected)
            }
            className="pressable h-8 rounded-md px-3 text-[13px] text-foreground transition-colors hover:bg-raised"
          >
            Settle together
          </button>
        )}
        {settledPicked.length > 0 && (
          <button
            type="button"
            onClick={unsettle}
            className="pressable h-8 rounded-md px-3 text-[13px] text-foreground transition-colors hover:bg-raised"
          >
            Unsettle
          </button>
        )}
        <button
          type="button"
          onClick={() => (n === 1 ? remove() : setConfirming(true))}
          className="pressable inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-[13px] text-muted-foreground transition-colors hover:bg-raised hover:text-negative"
        >
          <Trash className="size-3.5" strokeWidth={1.8} />
          Delete
        </button>
        <ConfirmDelete
          open={confirming}
          onOpenChange={setConfirming}
          title={`Delete ${countLabel(n)}?`}
          description="They’re removed from every total and screen. You can undo for a few seconds afterwards."
          confirmLabel={`Delete ${countLabel(n)}`}
          onConfirm={remove}
        />
        <button
          type="button"
          aria-label="Clear selection"
          onClick={clearSelected}
          className="grid size-8 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-raised hover:text-foreground"
        >
          <X className="size-4" strokeWidth={1.8} />
        </button>
      </div>
    </div>
  );
}

/* ── States ───────────────────────────────────────────────────────────── */

function PinnedNotice({ count }: { count: number }) {
  const resetFilters = useTableStore((s) => s.resetFilters);
  const label = useTableStore((s) => s.pinLabel);
  return (
    <div className="flex items-center justify-between gap-3 rounded-md border border-accent/30 bg-accent-soft px-3.5 py-2 text-[13px]">
      <span>
        Showing the <span className="tabular-nums">{count}</span>{' '}
        {count === 1 ? 'transaction' : 'transactions'} {label}
      </span>
      <button
        type="button"
        onClick={resetFilters}
        className="shrink-0 font-medium text-accent hover:underline"
      >
        Show all
      </button>
    </div>
  );
}

function EmptyResult({ hasAny }: { hasAny: boolean }) {
  const resetFilters = useTableStore((s) => s.resetFilters);
  return (
    <div className="rounded-lg border border-border bg-surface px-5 py-10 text-center">
      <p className="text-[14px] font-medium">
        {hasAny ? 'No transactions match' : 'No transactions yet'}
      </p>
      <p className="mt-1 text-[13px] text-muted-foreground">
        {hasAny
          ? 'Try a different search, or widen the date range in the top bar.'
          : 'Upload a bank statement to see every transaction here.'}
      </p>
      {hasAny && (
        <button
          type="button"
          onClick={resetFilters}
          className="mt-4 text-[13px] font-medium text-accent hover:underline"
        >
          Clear filters
        </button>
      )}
    </div>
  );
}

/** Washes rows brass when a mutation (table edit or copilot) touches them.
 * Web Animations API on the row element: compositor-friendly, replays on
 * every change, and doesn't remount the row (focus stays where it was). */
function useChangedWash() {
  const changed = useAppStore((s) => s.changed);
  const lastAt = useRef(0);
  useEffect(() => {
    if (!changed || changed.at === lastAt.current) return;
    lastAt.current = changed.at;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const frame = requestAnimationFrame(() => {
      for (const id of changed.ids) {
        for (const el of document.querySelectorAll<HTMLElement>(`[data-row-id="${CSS.escape(id)}"]`)) {
          el.animate(
            [
              { backgroundColor: 'color-mix(in oklab, var(--brass) 20%, transparent)' },
              { backgroundColor: 'transparent' },
            ],
            { duration: reduce ? 900 : 1800, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
          );
        }
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [changed]);
}
