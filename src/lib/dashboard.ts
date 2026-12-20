import type { Transaction } from '@/db/schema';
import { filterTransactions, type RuleRecord } from './agent-plan';
import type { CategoryType } from './categories';
import { normalizeMatchKey } from './parse-statement';
import { prettyVendor } from './vendor';

export interface DateRange {
  from: string;
  to: string;
}

export type FlagSource = 'rule-conflict' | 'low-confidence';
export type ReviewSourceFilter = 'all' | FlagSource;
export type SortKey = 'date' | 'amount';
export type SortDir = 'asc' | 'desc';

const DAY_MS = 24 * 60 * 60 * 1000;

const money = (value: number): number =>
  Math.round((value + Number.EPSILON) * 100) / 100;

/**
 * The four-bucket model. Raw debit/credit totals mislead (most money out is
 * investment deposits and transfers), so every row lands in exactly one of:
 *
 * - income:       real inflows (category Income)
 * - spent:        consumption debits, Unknown/uncategorised debits included
 *                 (unknown counts as spend until proven otherwise)
 * - refund:       consumption-category credits (refunds, cashback,
 *                 reversals) — they reduce spent, they are not income
 * - invested:     Trading & Investments, deposits out and withdrawals in
 * - neutral:      Peer Transfers either way: kept out of the main numbers.
 *                 Peer payments that were really spending (a trip split) are
 *                 meant to be recategorised, e.g. with the date-range bulk edit
 * - unclassified: credits we can't call income: Unknown, Other, uncategorised
 */
export type Bucket =
  | 'income'
  | 'spent'
  | 'refund'
  | 'invested'
  | 'neutral'
  | 'unclassified';

export function bucketOf(row: Pick<Transaction, 'type' | 'category'>): Bucket {
  const cat = row.category;
  if (cat === 'Trading & Investments') return 'invested';
  if (cat === 'Peer Transfers') return 'neutral';
  if (row.type === 'debit') return 'spent';
  if (cat === 'Income') return 'income';
  if (cat === null || cat === 'Unknown' || cat === 'Other') return 'unclassified';
  return 'refund';
}

export interface Kpis {
  income: number;
  incomeCount: number;
  /** Consumption before refunds; what the category breakdown sums to. */
  spentGross: number;
  refunds: number;
  refundCount: number;
  /** spentGross − refunds: the Spent card. */
  spent: number;
  spentCount: number;
  investedOut: number;
  investedIn: number;
  /** Deposits − withdrawals; negative when more came back than went in. */
  invested: number;
  investedCount: number;
  /** income − spent − invested. */
  leftOver: number;
  neutralOut: number;
  neutralIn: number;
  neutralCount: number;
  unclassifiedIn: number;
  unclassifiedCount: number;
}

export function computeKpis(rows: readonly Transaction[]): Kpis {
  const sum = { income: 0, spent: 0, refund: 0, investedOut: 0, investedIn: 0, neutralOut: 0, neutralIn: 0, unclassified: 0 };
  const count = { income: 0, spent: 0, refund: 0, invested: 0, neutral: 0, unclassified: 0 };
  for (const row of rows) {
    const bucket = bucketOf(row);
    count[bucket] += 1;
    if (bucket === 'invested') {
      if (row.type === 'debit') sum.investedOut += row.amount;
      else sum.investedIn += row.amount;
    } else if (bucket === 'neutral') {
      if (row.type === 'debit') sum.neutralOut += row.amount;
      else sum.neutralIn += row.amount;
    } else {
      sum[bucket] += row.amount;
    }
  }
  const spent = sum.spent - sum.refund;
  const invested = sum.investedOut - sum.investedIn;
  return {
    income: money(sum.income),
    incomeCount: count.income,
    spentGross: money(sum.spent),
    refunds: money(sum.refund),
    refundCount: count.refund,
    spent: money(spent),
    spentCount: count.spent,
    investedOut: money(sum.investedOut),
    investedIn: money(sum.investedIn),
    invested: money(invested),
    investedCount: count.invested,
    leftOver: money(sum.income - spent - invested),
    neutralOut: money(sum.neutralOut),
    neutralIn: money(sum.neutralIn),
    neutralCount: count.neutral,
    unclassifiedIn: money(sum.unclassified),
    unclassifiedCount: count.unclassified,
  };
}

/** The window of equal length right before `range`, for "vs previous". */
export function previousRange(range: DateRange): DateRange {
  const from = Date.parse(`${range.from}T00:00:00Z`);
  const to = Date.parse(`${range.to}T00:00:00Z`);
  const span = to - from + DAY_MS;
  const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
  return { from: iso(from - span), to: iso(from - DAY_MS) };
}

/** Percent change from `prev` to `current`; null when there's no base. */
export function percentChange(current: number, prev: number): number | null {
  if (prev <= 0) return null;
  return ((current - prev) / prev) * 100;
}

export interface CategorySlice {
  category: CategoryType;
  total: number;
  count: number;
  /** total / all consumption (before refunds), 0–1. */
  share: number;
  /** The category's spent rows, for opening them in the ledger. */
  ids: string[];
  /** Up to two vendors that took the most money, for the row's subtitle. */
  topVendors: string[];
  /** The same category's spend in the baseline rows; null when no baseline
   * was given. 0 means the category is new this period. */
  prevTotal: number | null;
}

/**
 * Consumption by category, biggest first. With `baselineRows` (the comparison
 * period) each slice also carries what that category came to back then.
 */
export function computeCategoryBreakdown(
  rows: readonly Transaction[],
  baselineRows?: readonly Transaction[] | null,
): CategorySlice[] {
  const byCategory = new Map<CategoryType, CategorySlice & { vendors: Map<string, { name: string; total: number }> }>();
  for (const row of rows) {
    if (bucketOf(row) !== 'spent') continue;
    const cat = row.category ?? 'Unknown';
    let slice = byCategory.get(cat);
    if (!slice) {
      slice = {
        category: cat,
        total: 0,
        count: 0,
        share: 0,
        ids: [],
        topVendors: [],
        prevTotal: baselineRows ? 0 : null,
        vendors: new Map(),
      };
      byCategory.set(cat, slice);
    }
    slice.total = money(slice.total + row.amount);
    slice.count += 1;
    slice.ids.push(row.id);
    const name = prettyVendor(row.particulars);
    const key = name.toLowerCase();
    const vendor = slice.vendors.get(key) ?? { name, total: 0 };
    vendor.total += row.amount;
    slice.vendors.set(key, vendor);
  }
  if (baselineRows) {
    for (const row of baselineRows) {
      if (bucketOf(row) !== 'spent') continue;
      const slice = byCategory.get(row.category ?? 'Unknown');
      if (slice) slice.prevTotal = money((slice.prevTotal ?? 0) + row.amount);
    }
  }
  const slices = [...byCategory.values()]
    .map(({ vendors, ...slice }) => ({
      ...slice,
      topVendors: [...vendors.values()]
        .sort((x, y) => y.total - x.total || x.name.localeCompare(y.name))
        .slice(0, 2)
        .map((v) => v.name),
    }))
    .sort((a, b) => b.total - a.total);
  const all = slices.reduce((sum, slice) => sum + slice.total, 0);
  for (const slice of slices) slice.share = all > 0 ? slice.total / all : 0;
  return slices;
}

export interface VendorStat {
  vendor: string;
  total: number;
  count: number;
  /** The category most of this vendor's payments carry. */
  category: CategoryType;
  ids: string[];
}

function groupByVendor(rows: readonly Transaction[]): (VendorStat & { amounts: number[] })[] {
  const byVendor = new Map<string, VendorStat & { amounts: number[]; cats: Map<CategoryType, number> }>();
  for (const row of rows) {
    if (bucketOf(row) !== 'spent') continue;
    const vendor = prettyVendor(row.particulars);
    const key = vendor.toLowerCase();
    const cat = row.category ?? 'Unknown';
    let stat = byVendor.get(key);
    if (!stat) {
      stat = { vendor, total: 0, count: 0, category: cat, ids: [], amounts: [], cats: new Map() };
      byVendor.set(key, stat);
    }
    stat.total = money(stat.total + row.amount);
    stat.count += 1;
    stat.ids.push(row.id);
    stat.amounts.push(row.amount);
    stat.cats.set(cat, (stat.cats.get(cat) ?? 0) + 1);
  }
  return [...byVendor.values()].map(({ cats, ...stat }) => ({
    ...stat,
    category: [...cats.entries()].sort((a, b) => b[1] - a[1])[0]![0],
  }));
}

/**
 * Who the money went to: consumption payments grouped by display vendor,
 * biggest total first (ties: more payments, then name, so the order is
 * stable). Used for the vendor breakdown inside a category.
 */
export function computeVendorLeaderboard(
  rows: readonly Transaction[],
  limit = Infinity,
): VendorStat[] {
  return groupByVendor(rows)
    .map((v) => ({ vendor: v.vendor, total: v.total, count: v.count, category: v.category, ids: v.ids }))
    .sort((a, b) => b.total - a.total || b.count - a.count || a.vendor.localeCompare(b.vendor))
    .slice(0, limit);
}

export interface Habit extends VendorStat {
  /** The middle payment amount: what one visit usually costs. */
  typical: number;
}

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/**
 * Places paid again and again: vendors with at least `minCount` payments in
 * the period, most often first (ties: bigger total, then name). Small repeated
 * payments are where money leaks, and a total ranking can't show them.
 */
export function computeHabits(
  rows: readonly Transaction[],
  minCount = 3,
  limit = 5,
): Habit[] {
  return groupByVendor(rows)
    .filter((v) => v.count >= minCount)
    .map(({ amounts, ...stat }) => ({ ...stat, typical: money(median(amounts)) }))
    .sort((a, b) => b.count - a.count || b.total - a.total || a.vendor.localeCompare(b.vendor))
    .slice(0, limit);
}

/** The single largest consumption payments in the period, biggest first. */
export function computeBiggestPayments(
  rows: readonly Transaction[],
  limit = 5,
): Transaction[] {
  return rows
    .filter((row) => bucketOf(row) === 'spent')
    .sort((a, b) => b.amount - a.amount || (a.date < b.date ? 1 : -1))
    .slice(0, limit);
}

export interface SmallPayments {
  threshold: number;
  count: number;
  total: number;
  /** count / all consumption payments, 0–1. */
  shareOfPayments: number;
  ids: string[];
}

/** Consumption payments under `threshold`: where money leaks quietly. */
export function computeSmallPayments(
  rows: readonly Transaction[],
  threshold = 100,
): SmallPayments {
  let all = 0;
  let total = 0;
  const ids: string[] = [];
  for (const row of rows) {
    if (bucketOf(row) !== 'spent') continue;
    all += 1;
    if (row.amount < threshold) {
      total += row.amount;
      ids.push(row.id);
    }
  }
  return {
    threshold,
    count: ids.length,
    total: money(total),
    shareOfPayments: all > 0 ? ids.length / all : 0,
    ids,
  };
}

/**
 * How cuttable each category is, set once per category:
 * - essential:     you pay it regardless (bills, health, getting around, fees)
 * - flexible:      needed, but the amount is yours to shape (food, clothes)
 * - discretionary: optional (shopping, trips, misc)
 * Unknown / uncategorised spend stays "unsorted" rather than guessed.
 */
export type SpendNature = 'essential' | 'flexible' | 'discretionary' | 'unsorted';

export const CATEGORY_NATURE: Partial<Record<CategoryType, Exclude<SpendNature, 'unsorted'>>> = {
  Medical: 'essential',
  'Subscriptions & Utilities': 'essential',
  Transport: 'essential',
  'Bank Charges': 'essential',
  'Food & Grocery': 'flexible',
  'Daily Expenses': 'flexible',
  'Clothing & Apparel': 'flexible',
  'General Shopping & Electronics': 'discretionary',
  'Travel & Trips': 'discretionary',
  Other: 'discretionary',
};

export type NatureSplit = Record<SpendNature, number> & { total: number };

/** Consumption (before refunds) split by how cuttable it is. */
export function computeNatureSplit(rows: readonly Transaction[]): NatureSplit {
  const split = { essential: 0, flexible: 0, discretionary: 0, unsorted: 0 };
  for (const row of rows) {
    if (bucketOf(row) !== 'spent') continue;
    const nature = (row.category && CATEGORY_NATURE[row.category]) ?? 'unsorted';
    split[nature] += row.amount;
  }
  return {
    essential: money(split.essential),
    flexible: money(split.flexible),
    discretionary: money(split.discretionary),
    unsorted: money(split.unsorted),
    total: money(split.essential + split.flexible + split.discretionary + split.unsorted),
  };
}

export interface PacePoint {
  /** 1-based day of the tracked window. */
  day: number;
  date: string;
  /** Running spend so far; null after the last day with data. */
  current: number | null;
  /** The comparison window's running spend at the same day. */
  baseline: number | null;
  /** Straight line from today's total to the window's end at today's rate. */
  projection: number | null;
}

export interface SpendPace {
  window: DateRange;
  /** 'month' compares to the previous calendar month, 'range' to the
   * equal-length window right before. */
  baselineKind: 'month' | 'range';
  /** Null when the data doesn't cover the whole comparison window. */
  baselineWindow: DateRange | null;
  /** Last day of the window the data reaches. */
  asOf: string;
  elapsed: number;
  totalDays: number;
  spent: number;
  baselineByNow: number | null;
  baselineTotal: number | null;
  /** Month-end estimate at today's rate; null once the window is complete. */
  projected: number | null;
  points: PacePoint[];
}

const isoDay = (t: number) => new Date(t).toISOString().slice(0, 10);
const dayMs = (iso: string) => Date.parse(`${iso}T00:00:00Z`);

function isWholeMonth(range: DateRange): boolean {
  if (!range.from.endsWith('-01')) return false;
  if (range.from.slice(0, 7) !== range.to.slice(0, 7)) return false;
  return isoDay(dayMs(range.to) + DAY_MS).endsWith('-01');
}

function previousMonth(range: DateRange): DateRange {
  const to = isoDay(dayMs(range.from) - DAY_MS);
  return { from: `${to.slice(0, 7)}-01`, to };
}

/** Net spend (consumption minus refunds) per day, as a running total. */
function cumulativeSpend(rows: readonly Transaction[], range: DateRange): number[] {
  const byDay = new Map<string, number>();
  for (const row of rows) {
    if (row.date < range.from || row.date > range.to) continue;
    const bucket = bucketOf(row);
    if (bucket !== 'spent' && bucket !== 'refund') continue;
    const sign = bucket === 'spent' ? 1 : -1;
    byDay.set(row.date, (byDay.get(row.date) ?? 0) + sign * row.amount);
  }
  const out: number[] = [];
  let total = 0;
  for (let t = dayMs(range.from); t <= dayMs(range.to); t += DAY_MS) {
    total += byDay.get(isoDay(t)) ?? 0;
    out.push(money(total));
  }
  return out;
}

/**
 * "Am I on pace?": running spend through the tracked window, drawn against
 * the same running total for the window before. The window is the picked
 * range, or the latest calendar month in the data when nothing is picked.
 * A whole month compares to the previous calendar month day-by-day (a
 * 31-day month's last day is dropped against a 30-day one; the total still
 * counts it). The comparison only shows when the data covers all of it,
 * the same rule as `comparisonWindows`. Pass `countedRows` so settled
 * payments don't count.
 */
export interface ComparisonWindows {
  window: DateRange;
  /** 'month' compares to the previous calendar month, 'range' to the
   * equal-length window right before. */
  baselineKind: 'month' | 'range';
  /** Null when the data doesn't cover the whole comparison window. */
  baselineWindow: DateRange | null;
  /** Earliest and latest dates in `rows`. */
  earliest: string;
  latest: string;
}

/**
 * The window being looked at and the one to compare it against: the picked
 * range, or the latest calendar month in the data when nothing is picked.
 * A whole month compares to the previous calendar month, anything else to
 * the equal-length window right before. The baseline is null unless the data
 * covers all of it (a half-covered window would fake a big change). Null when
 * there are no rows or the range lies after them. One source for the pace
 * chart, the KPI "vs previous" note and the category change chips, so they
 * always compare the same two periods.
 */
export function comparisonWindows(
  rows: readonly Pick<Transaction, 'date'>[],
  range: DateRange | null,
): ComparisonWindows | null {
  if (rows.length === 0) return null;
  let earliest = rows[0]!.date;
  let latest = rows[0]!.date;
  for (const row of rows) {
    if (row.date < earliest) earliest = row.date;
    if (row.date > latest) latest = row.date;
  }

  let window = range;
  if (!window) {
    const month = latest.slice(0, 7);
    const from = `${month}-01`;
    const next = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 1));
    window = { from, to: isoDay(next.getTime() - DAY_MS) };
  }
  if (latest < window.from) return null;

  const baselineKind = isWholeMonth(window) ? 'month' : 'range';
  const candidate = baselineKind === 'month' ? previousMonth(window) : previousRange(window);
  return {
    window,
    baselineKind,
    baselineWindow: earliest <= candidate.from ? candidate : null,
    earliest,
    latest,
  };
}

export function computeSpendPace(
  rows: readonly Transaction[],
  range: DateRange | null,
): SpendPace | null {
  const windows = comparisonWindows(rows, range);
  if (!windows) return null;
  const { window, baselineKind, baselineWindow, latest } = windows;

  const asOf = latest < window.to ? latest : window.to;
  const totalDays = Math.round((dayMs(window.to) - dayMs(window.from)) / DAY_MS) + 1;
  const elapsed = Math.round((dayMs(asOf) - dayMs(window.from)) / DAY_MS) + 1;
  const current = cumulativeSpend(rows, { from: window.from, to: asOf });
  const spent = current[current.length - 1] ?? 0;

  const baseline = baselineWindow ? cumulativeSpend(rows, baselineWindow) : null;
  const baselineAt = (i: number) =>
    baseline ? baseline[Math.min(i, baseline.length - 1)]! : null;

  const partial = elapsed < totalDays;
  const perDay = spent / elapsed;
  const points: PacePoint[] = [];
  for (let i = 0; i < totalDays; i++) {
    points.push({
      day: i + 1,
      date: isoDay(dayMs(window.from) + i * DAY_MS),
      current: i < elapsed ? current[i]! : null,
      baseline: baselineAt(i),
      projection: partial && i >= elapsed - 1 ? money(spent + perDay * (i - (elapsed - 1))) : null,
    });
  }

  return {
    window,
    baselineKind,
    baselineWindow,
    asOf,
    elapsed,
    totalDays,
    spent,
    baselineByNow: baselineAt(elapsed - 1),
    baselineTotal: baseline ? baseline[baseline.length - 1]! : null,
    projected: partial ? money(perDay * totalDays) : null,
    points,
  };
}

export function matchedRulesFor(
  txn: Pick<Transaction, 'particulars'> & { type?: Transaction['type'] },
  rules: readonly RuleRecord[],
): RuleRecord[] {
  const key = normalizeMatchKey(txn.particulars);
  const seenIds = new Set<string>();
  const matched: RuleRecord[] = [];
  for (const rule of rules) {
    if (rule.vendorPattern.length === 0 || seenIds.has(rule.id)) continue;
    seenIds.add(rule.id);
    const direction = rule.direction ?? 'any';
    if (txn.type && direction !== 'any' && direction !== txn.type) continue;
    if (key.includes(rule.vendorPattern)) matched.push(rule);
  }
  return matched;
}

export function flagSource(
  txn: Pick<Transaction, 'particulars' | 'isClarificationNeeded'>,
  rules: readonly RuleRecord[],
): FlagSource | null {
  if (!txn.isClarificationNeeded) return null;
  const matched = matchedRulesFor(txn, rules);
  if (matched.length === 0) return 'low-confidence';
  if (matched.length > 1) return 'rule-conflict';
  const [rule] = matched;
  const consistent = rule!.alternates.every(
    (alternate) => alternate === rule!.category,
  );
  return consistent ? 'low-confidence' : 'rule-conflict';
}

export interface FlagCounts {
  total: number;
  ruleConflict: number;
  lowConfidence: number;
}

export function flagCounts(
  rows: readonly Transaction[],
  rules: readonly RuleRecord[],
): FlagCounts {
  let total = 0;
  let ruleConflict = 0;
  for (const row of rows) {
    if (!row.isClarificationNeeded) continue;
    total += 1;
    if (flagSource(row, rules) === 'rule-conflict') ruleConflict += 1;
  }
  return {
    total,
    ruleConflict,
    lowConfidence: total - ruleConflict,
  };
}

export function dateFilteredRows(
  rows: readonly Transaction[],
  dateRange?: DateRange | null,
): Transaction[] {
  return filterTransactions(rows, dateRange ? { dateRange } : {});
}

export interface DashboardQuery {
  transactions: readonly Transaction[];
  rules: readonly RuleRecord[];
  view: 'all' | 'review';
  dateRange?: DateRange | null;
  categoryFilter?: CategoryType | null;
  reviewSource?: ReviewSourceFilter;
  sort?: { key: SortKey; dir: SortDir };
}

export interface DerivedRow extends Transaction {
  flagSource: FlagSource | null;
}

export function deriveDashboardRows(query: DashboardQuery): DerivedRow[] {
  const filtered = filterTransactions(query.transactions, {
    dateRange: query.dateRange ?? undefined,
    category: query.categoryFilter ?? undefined,
    needsReview: query.view === 'review' ? true : undefined,
  });
  let rows: DerivedRow[] = filtered.map((row) => ({
    ...row,
    flagSource: flagSource(row, query.rules),
  }));
  const source = query.reviewSource ?? 'all';
  if (query.view === 'review' && source !== 'all') {
    rows = rows.filter((row) => row.flagSource === source);
  }
  rows = [...rows].sort((a, b) => b.date.localeCompare(a.date));
  const sort = query.sort;
  if (sort) {
    const dir = sort.dir === 'asc' ? 1 : -1;
    rows = [...rows].sort((a, b) => {
      const cmp =
        sort.key === 'date'
          ? a.date.localeCompare(b.date)
          : a.amount - b.amount;
      if (cmp !== 0) return cmp * dir;
      return 0;
    });
  }
  return rows;
}

/** How many rows each rule currently matches (same substring logic as
 * `matchedRulesFor`), keyed by rule id. For the Rules screen. */
export function ruleMatchCounts(
  rows: readonly Pick<Transaction, 'particulars'>[],
  rules: readonly RuleRecord[],
): Map<string, number> {
  const counts = new Map<string, number>(rules.map((rule) => [rule.id, 0]));
  for (const row of rows) {
    for (const rule of matchedRulesFor(row, rules)) {
      counts.set(rule.id, (counts.get(rule.id) ?? 0) + 1);
    }
  }
  return counts;
}

/**
 * The review tier a row is in (derived; confidence itself isn't stored):
 * - applied:   not flagged (rule match or high confidence) → quiet
 * - suggested: flagged, a real guess kept (medium confidence) → one-tap confirm
 * - unknown:   flagged and Unknown (low confidence / no evidence) → needs a human
 * - conflict:  flagged because a matching rule has conflicting history
 */
export type ReviewState = 'applied' | 'suggested' | 'unknown' | 'conflict';

export function reviewState(
  txn: Pick<Transaction, 'particulars' | 'isClarificationNeeded' | 'category'>,
  rules: readonly RuleRecord[],
): ReviewState {
  if (!txn.isClarificationNeeded) return 'applied';
  if (flagSource(txn, rules) === 'rule-conflict') return 'conflict';
  if (txn.category === null || txn.category === 'Unknown') return 'unknown';
  return 'suggested';
}

export interface ReviewCounts {
  unknown: number;
  conflict: number;
  suggested: number;
  /** What the "to review" badge shows: unknown + conflict (not suggested). */
  needsReview: number;
}

export function reviewCounts(
  rows: readonly Transaction[],
  rules: readonly RuleRecord[],
): ReviewCounts {
  const counts = { unknown: 0, conflict: 0, suggested: 0 };
  for (const row of rows) {
    const state = reviewState(row, rules);
    if (state !== 'applied') counts[state] += 1;
  }
  return { ...counts, needsReview: counts.unknown + counts.conflict };
}
