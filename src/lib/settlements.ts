/**
 * Settlements: money that passed through the user. Dad sends ₹1,000, the
 * user pays the pharmacy ₹600 and a cab ₹300 on his behalf: those rows are
 * neither the user's spending nor their income.
 *
 * Counting is per group: the smaller side is fully covered and drops out;
 * the larger side keeps only the uncovered part, spread across its rows in
 * proportion to their amounts (₹100 of the ₹1,000 above stays a credit).
 * Groups missing a side (one row removed) count as if unsettled.
 *
 * Pure; the client runs it over the store, so no endpoint is needed to read.
 */
import type { CategoryType } from './categories';

export interface SettleableRow {
  id: string;
  date: string;
  amount: number;
  type: 'debit' | 'credit';
  category: CategoryType | null;
  settlementId: string | null;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** For every row in a settlement: the part of its amount that still counts. */
export function countedAmounts(rows: readonly SettleableRow[]): Map<string, number> {
  const groups = new Map<string, SettleableRow[]>();
  for (const row of rows) {
    if (!row.settlementId) continue;
    const group = groups.get(row.settlementId);
    if (group) group.push(row);
    else groups.set(row.settlementId, [row]);
  }
  const counted = new Map<string, number>();
  for (const group of groups.values()) {
    const credits = group.filter((r) => r.type === 'credit');
    const debits = group.filter((r) => r.type === 'debit');
    const c = credits.reduce((s, r) => s + r.amount, 0);
    const d = debits.reduce((s, r) => s + r.amount, 0);
    if (c === 0 || d === 0) {
      for (const r of group) counted.set(r.id, r.amount);
      continue;
    }
    const [covered, over, total] = c >= d ? [debits, credits, c] : [credits, debits, d];
    const leftover = Math.abs(c - d);
    for (const r of covered) counted.set(r.id, 0);
    for (const r of over) counted.set(r.id, round2((r.amount * leftover) / total));
  }
  return counted;
}

/**
 * Rows as the totals should see them: fully covered rows removed, partly
 * covered ones carrying only what still counts. Run over ALL rows before
 * date filtering, so a settlement spanning two months still nets out.
 */
export function countedRows<T extends SettleableRow>(rows: readonly T[]): T[] {
  const counted = countedAmounts(rows);
  const out: T[] = [];
  for (const row of rows) {
    const amount = counted.get(row.id);
    if (amount === undefined) out.push(row);
    else if (amount > 0) out.push({ ...row, amount });
  }
  return out;
}

/** How much spending, among these rows, someone else covered. */
export function settledSpend(rows: readonly SettleableRow[], all: readonly SettleableRow[]): number {
  const counted = countedAmounts(all);
  let total = 0;
  for (const row of rows) {
    if (row.type !== 'debit' || !row.settlementId) continue;
    total += row.amount - (counted.get(row.id) ?? row.amount);
  }
  return round2(total);
}

// --- suggestions ----------------------------------------------------------------

export interface SettlementSuggestion {
  creditId: string;
  debitIds: string[];
  /** Credit minus the debits' sum (0 for an exact match). */
  difference: number;
}

const DAY = 86_400_000;
const DAYS_BEFORE = 14;
const DAYS_AFTER = 3;
const MAX_DEBITS = 6;
const MAX_CANDIDATES = 14;
const TOLERANCE = 1;

/** Credits that are never money passed through you. */
const NOT_A_COVER = new Set<CategoryType>(['Refund', 'Trading & Investments']);
/** Debits nobody pays you back for. */
const NOT_COVERED = new Set<CategoryType>(['Trading & Investments', 'Bank Charges', 'Peer Transfers']);

const dayOf = (iso: string) => Date.parse(`${iso}T00:00:00Z`);

/** The smallest set of candidates summing to the target within ₹1, nearest dates first. */
function findCover(target: number, candidates: SettleableRow[]): SettleableRow[] | null {
  let best: SettleableRow[] | null = null;
  let bestDiff = Infinity;
  const pick: SettleableRow[] = [];
  const walk = (start: number, sum: number) => {
    const diff = Math.abs(target - sum);
    if (pick.length > 0 && diff <= TOLERANCE) {
      const better =
        !best || pick.length < best.length || (pick.length === best.length && diff < bestDiff);
      if (better) {
        best = [...pick];
        bestDiff = diff;
      }
      return;
    }
    if (pick.length >= MAX_DEBITS || (best && pick.length + 1 >= best.length)) return;
    for (let i = start; i < candidates.length; i++) {
      const next = sum + candidates[i].amount;
      if (next > target + TOLERANCE) continue;
      pick.push(candidates[i]);
      walk(i + 1, next);
      pick.pop();
    }
  };
  walk(0, 0);
  return best;
}

/**
 * Credits that look like they paid back a set of the user's debits: same total
 * (within ₹1), debits from the two weeks before the credit (or a few days
 * after). Each debit is offered for at most one credit. `dismissed` holds
 * credit ids the user said no to.
 */
export function suggestSettlements(
  rows: readonly SettleableRow[],
  dismissed: ReadonlySet<string> = new Set(),
  preferCredits: ReadonlySet<string> = new Set(),
): SettlementSuggestion[] {
  const open = rows.filter((r) => !r.settlementId && r.amount > 0);
  const credits = open
    .filter((r) => r.type === 'credit' && !dismissed.has(r.id) && !(r.category && NOT_A_COVER.has(r.category)))
    .sort((a, b) => Number(preferCredits.has(b.id)) - Number(preferCredits.has(a.id)) || a.date.localeCompare(b.date));
  const debits = open.filter((r) => r.type === 'debit' && !(r.category && NOT_COVERED.has(r.category)));
  const used = new Set<string>();
  const out: SettlementSuggestion[] = [];

  for (const credit of credits) {
    const at = dayOf(credit.date);
    const candidates = debits
      .filter((d) => {
        if (used.has(d.id) || d.amount > credit.amount + TOLERANCE) return false;
        const t = dayOf(d.date);
        return t >= at - DAYS_BEFORE * DAY && t <= at + DAYS_AFTER * DAY;
      })
      .sort((a, b) => Math.abs(dayOf(a.date) - at) - Math.abs(dayOf(b.date) - at) || b.amount - a.amount)
      .slice(0, MAX_CANDIDATES);
    const cover = findCover(credit.amount, candidates);
    if (!cover) continue;
    for (const d of cover) used.add(d.id);
    const sum = cover.reduce((s, d) => s + d.amount, 0);
    out.push({
      creditId: credit.id,
      debitIds: cover.map((d) => d.id),
      difference: round2(credit.amount - sum),
    });
  }
  return out;
}
