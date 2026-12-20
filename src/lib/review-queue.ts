import type { Transaction } from '@/db/schema';
import type { RuleRecord } from './agent-plan';
import type { CategoryType } from './categories';
import { matchedRulesFor, reviewState, type ReviewState } from './dashboard';
import { normalizeMatchKey } from './parse-statement';
import { MIN_PATTERN_LENGTH } from './rule-request';
import { prettyVendor } from './vendor';

/**
 * The Review screen's queue: rows that need a human, grouped by vendor so
 * one answer (saved as a rule) settles every payment to that vendor.
 *
 * A vendor is "worth a rule" when it repeats or is big: 3+ payments, or
 * ₹1,000+ in total, or any single payment of ₹2,000+. Those are the top of
 * the queue, biggest rupee total first, capped at 10, so it fits one
 * skippable screen. Everything else is a one-off (often a trip or split
 * bills), better handled by selecting a date range in Transactions and
 * categorising together, so no rule is made from a single peer payment.
 */

export const WORTH_A_RULE = { minCount: 3, minTotal: 1000, minSingle: 2000, limit: 10 } as const;

export interface VendorGroup {
  /** Normalised vendor text: the rule pattern this group would save. */
  pattern: string;
  vendor: string;
  rows: Transaction[];
  count: number;
  total: number;
  /** Strongest reason it's here: conflict > unknown > suggested. */
  state: Exclude<ReviewState, 'applied'>;
  /** The categoriser's guess when every suggested row agrees, for one-tap confirm. */
  guess: CategoryType | null;
  /** Categories this vendor's matching rule has disagreed between. */
  conflicting: CategoryType[];
  firstDate: string;
  lastDate: string;
}

export interface ReviewQueue {
  /** Vendors worth a rule, biggest first, at most WORTH_A_RULE.limit. */
  vendors: VendorGroup[];
  /** Worth a rule but past the limit (shown as "N more" after this round). */
  overflow: number;
  /** Rows not in `vendors`: one-offs and patterns too short to be a rule. */
  oneOffs: Transaction[];
  oneOffTotal: number;
}

const RANK: Record<VendorGroup['state'], number> = { conflict: 3, unknown: 2, suggested: 1 };

export function buildReviewQueue(
  rows: readonly Transaction[],
  rules: readonly RuleRecord[],
): ReviewQueue {
  const groups = new Map<string, VendorGroup>();
  const loose: Transaction[] = [];

  for (const row of rows) {
    const state = reviewState(row, rules);
    if (state === 'applied') continue;
    const vendor = prettyVendor(row.particulars);
    const pattern = normalizeMatchKey(vendor);
    // "Always ask" rules mean one answer per payment, never a vendor-wide rule.
    const asks = matchedRulesFor(row, rules).some((rule) => rule.mode === 'ask');
    if (asks || pattern.length < MIN_PATTERN_LENGTH) {
      loose.push(row);
      continue;
    }
    let group = groups.get(pattern);
    if (!group) {
      group = {
        pattern,
        vendor,
        rows: [],
        count: 0,
        total: 0,
        state,
        guess: null,
        conflicting: [],
        firstDate: row.date,
        lastDate: row.date,
      };
      groups.set(pattern, group);
    }
    group.rows.push(row);
    group.count += 1;
    group.total = Math.round((group.total + row.amount) * 100) / 100;
    if (RANK[state] > RANK[group.state]) group.state = state;
    if (row.date < group.firstDate) group.firstDate = row.date;
    if (row.date > group.lastDate) group.lastDate = row.date;
  }

  for (const group of groups.values()) {
    const guesses = new Set(
      group.rows
        .map((row) => row.category)
        .filter((cat): cat is CategoryType => cat !== null && cat !== 'Unknown'),
    );
    group.guess = group.state === 'suggested' && guesses.size === 1 ? [...guesses][0]! : null;
    if (group.state === 'conflict') {
      const key = group.rows[0] ? normalizeMatchKey(group.rows[0].particulars) : '';
      const cats = new Set<CategoryType>();
      for (const rule of rules) {
        if (rule.vendorPattern && key.includes(rule.vendorPattern)) {
          cats.add(rule.category);
          for (const alt of rule.alternates) cats.add(alt as CategoryType);
        }
      }
      group.conflicting = [...cats];
    }
  }

  const worth = (g: VendorGroup) =>
    g.count >= WORTH_A_RULE.minCount ||
    g.total >= WORTH_A_RULE.minTotal ||
    g.rows.some((row) => row.amount >= WORTH_A_RULE.minSingle);

  const ranked = [...groups.values()]
    .filter(worth)
    .sort((a, b) => b.total - a.total || b.count - a.count || a.vendor.localeCompare(b.vendor));
  const vendors = ranked.slice(0, WORTH_A_RULE.limit);
  const inQueue = new Set(vendors.flatMap((g) => g.rows.map((row) => row.id)));
  const overflowIds = new Set(ranked.slice(WORTH_A_RULE.limit).flatMap((g) => g.rows.map((r) => r.id)));

  const oneOffs = [
    ...loose,
    ...[...groups.values()].flatMap((g) => g.rows).filter((row) => !inQueue.has(row.id) && !overflowIds.has(row.id)),
  ].sort((a, b) => a.date.localeCompare(b.date));

  return {
    vendors,
    overflow: ranked.length - vendors.length,
    oneOffs,
    oneOffTotal: Math.round(oneOffs.reduce((sum, row) => sum + row.amount, 0) * 100) / 100,
  };
}
