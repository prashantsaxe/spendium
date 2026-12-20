import type { Transaction } from '@/db/schema';
import type { RuleRecord } from './agent-plan';
import type { CategoryType } from './categories';
import { reviewState, type ReviewState } from './dashboard';
import { prettyVendor } from './vendor';

/** Filters the Transactions screen applies on top of the date range. Pure,
 * so the table component only renders what this returns. */
export interface TableFilters {
  query: string;
  type: 'all' | 'debit' | 'credit';
  categories: CategoryType[];
  tags: string[];
  /** needs-review = unknown + conflict; suggested = medium-confidence guesses */
  status: 'all' | 'needs-review' | 'suggested';
  /** Pinned row ids (e.g. "view all" from a copilot answer); null = off. */
  ids: string[] | null;
}

export type TableSortKey = 'date' | 'amount' | 'vendor';
export interface TableSort {
  key: TableSortKey;
  dir: 'asc' | 'desc';
}

export const EMPTY_FILTERS: TableFilters = {
  query: '',
  type: 'all',
  categories: [],
  tags: [],
  status: 'all',
  ids: null,
};

export function activeFilterCount(filters: TableFilters): number {
  return (
    (filters.query.trim() ? 1 : 0) +
    (filters.type !== 'all' ? 1 : 0) +
    (filters.categories.length > 0 ? 1 : 0) +
    (filters.tags.length > 0 ? 1 : 0) +
    (filters.status !== 'all' ? 1 : 0) +
    (filters.ids !== null ? 1 : 0)
  );
}

export interface TableRow extends Transaction {
  vendor: string;
  review: ReviewState;
}

function matchesStatus(review: ReviewState, status: TableFilters['status']): boolean {
  if (status === 'all') return true;
  if (status === 'suggested') return review === 'suggested';
  return review === 'unknown' || review === 'conflict';
}

/** Search matches vendor, raw particulars, category, notes and tags,
 * case-insensitively; every whitespace-separated term must match. */
export function filterTableRows(
  rows: readonly Transaction[],
  rules: readonly RuleRecord[],
  filters: TableFilters,
): TableRow[] {
  const terms = filters.query.toLowerCase().split(/\s+/).filter(Boolean);
  const categories = new Set(filters.categories);
  const tags = new Set(filters.tags);
  const ids = filters.ids ? new Set(filters.ids) : null;
  const out: TableRow[] = [];
  for (const row of rows) {
    if (ids && !ids.has(row.id)) continue;
    if (filters.type !== 'all' && row.type !== filters.type) continue;
    if (categories.size > 0 && (row.category === null || !categories.has(row.category))) continue;
    if (tags.size > 0 && !row.tags.some((tag) => tags.has(tag))) continue;
    const review = reviewState(row, rules);
    if (!matchesStatus(review, filters.status)) continue;
    const vendor = prettyVendor(row.particulars);
    if (terms.length > 0) {
      const haystack = [vendor, row.particulars, row.category ?? '', row.userNotes ?? '', ...row.tags]
        .join(' ')
        .toLowerCase();
      if (!terms.every((term) => haystack.includes(term))) continue;
    }
    out.push({ ...row, vendor, review });
  }
  return out;
}

/** Stable sort; ties fall back to newest first. */
export function sortTableRows(rows: readonly TableRow[], sort: TableSort): TableRow[] {
  const dir = sort.dir === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    let cmp = 0;
    if (sort.key === 'date') cmp = a.date.localeCompare(b.date);
    else if (sort.key === 'amount') cmp = a.amount - b.amount;
    else cmp = a.vendor.localeCompare(b.vendor, 'en', { sensitivity: 'base' });
    if (cmp !== 0) return cmp * dir;
    return b.date.localeCompare(a.date);
  });
}

/** Every tag in use, most used first: the options for the tag filter. */
export function collectTags(rows: readonly Pick<Transaction, 'tags'>[]): string[] {
  const counts = new Map<string, number>();
  for (const row of rows) for (const tag of row.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([tag]) => tag);
}

export interface RowTotals {
  count: number;
  debit: number;
  credit: number;
}

/** Out/in totals for whatever the table currently shows (footer line). */
export function totalsFor(rows: readonly Pick<Transaction, 'type' | 'amount'>[]): RowTotals {
  return rows.reduce<RowTotals>(
    (acc, row) => {
      acc.count += 1;
      if (row.type === 'debit') acc.debit = Math.round((acc.debit + row.amount) * 100) / 100;
      else acc.credit = Math.round((acc.credit + row.amount) * 100) / 100;
      return acc;
    },
    { count: 0, debit: 0, credit: 0 },
  );
}
