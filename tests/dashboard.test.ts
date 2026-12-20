import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import type { Transaction } from '../src/db/schema';
import type { RuleRecord } from '../src/lib/agent-plan';
import { CATEGORIES, type CategoryType } from '../src/lib/categories';
import {
  bucketOf,
  CATEGORY_NATURE,
  computeNatureSplit,
  computeSmallPayments,
  computeSpendPace,
  computeVendorLeaderboard,
  computeBiggestPayments,
  computeCategoryBreakdown,
  comparisonWindows,
  computeHabits,
  computeKpis,
  dateFilteredRows,
  deriveDashboardRows,
  flagCounts,
  flagSource,
  percentChange,
  previousRange,
  reviewCounts,
  reviewState,
  ruleMatchCounts,
} from '../src/lib/dashboard';

let seq = 0;
function txn(overrides: Partial<Transaction> & { amount: number; type: 'debit' | 'credit' }): Transaction {
  seq += 1;
  return {
    id: `t${seq}`,
    statementId: 's1',
    userId: 'u1',
    date: '2026-09-10',
    particulars: 'UPIAR/1/DR/SAMPLE',
    category: 'Other',
    tags: [],
    isClarificationNeeded: false,
    userNotes: null,
    ...overrides,
  } as Transaction;
}

function rule(overrides: Partial<RuleRecord> & { vendorPattern: string }): RuleRecord {
  return {
    id: `r-${overrides.vendorPattern}`,
    category: 'Other',
    confidence: 1,
    alternates: [],
    ...overrides,
  };
}

test('bucketOf: every row lands in exactly one bucket', () => {
  const b = (type: 'debit' | 'credit', category: CategoryType | null) =>
    bucketOf({ type, category });
  assert.equal(b('credit', 'Income'), 'income');
  assert.equal(b('debit', 'Food & Grocery'), 'spent');
  assert.equal(b('debit', 'Unknown'), 'spent'); // spend until proven otherwise
  assert.equal(b('debit', null), 'spent');
  assert.equal(b('credit', 'Refund'), 'refund');
  assert.equal(b('credit', 'Food & Grocery'), 'refund'); // cashback/reversal
  assert.equal(b('debit', 'Trading & Investments'), 'invested');
  assert.equal(b('credit', 'Trading & Investments'), 'invested');
  assert.equal(b('debit', 'Peer Transfers'), 'neutral');
  assert.equal(b('credit', 'Peer Transfers'), 'neutral');
  assert.equal(b('credit', 'Unknown'), 'unclassified'); // never income
  assert.equal(b('credit', 'Other'), 'unclassified');
  assert.equal(b('credit', null), 'unclassified');
});

test('computeKpis: four buckets, refunds net against spend, withdrawals against deposits', () => {
  const k = computeKpis([
    txn({ amount: 5000, type: 'credit', category: 'Income' }),
    txn({ amount: 300, type: 'debit', category: 'Food & Grocery' }),
    txn({ amount: 200, type: 'debit', category: 'Unknown' }),
    txn({ amount: 50, type: 'credit', category: 'Refund' }),
    txn({ amount: 1000, type: 'debit', category: 'Trading & Investments' }),
    txn({ amount: 400, type: 'credit', category: 'Trading & Investments' }),
    txn({ amount: 700, type: 'debit', category: 'Peer Transfers' }),
    txn({ amount: 90, type: 'credit', category: 'Unknown' }),
  ]);
  assert.equal(k.income, 5000);
  assert.equal(k.spentGross, 500);
  assert.equal(k.refunds, 50);
  assert.equal(k.spent, 450);
  assert.equal(k.invested, 600);
  assert.equal(k.leftOver, 3950); // 5000 − 450 − 600; neutral and unclassified stay out
  assert.equal(k.neutralOut, 700);
  assert.equal(k.unclassifiedIn, 90);
  assert.deepEqual(
    [k.incomeCount, k.spentCount, k.refundCount, k.investedCount, k.neutralCount, k.unclassifiedCount],
    [1, 2, 1, 2, 1, 1],
  );
});

test('computeKpis: net withdrawals make invested negative and raise left over', () => {
  const k = computeKpis([
    txn({ amount: 100, type: 'debit', category: 'Trading & Investments' }),
    txn({ amount: 250, type: 'credit', category: 'Trading & Investments' }),
  ]);
  assert.equal(k.invested, -150);
  assert.equal(k.leftOver, 150);
});

test('computeKpis: penny rounding stays at 2 decimals', () => {
  const k = computeKpis([
    txn({ amount: 0.1, type: 'debit' }),
    txn({ amount: 0.2, type: 'debit' }),
  ]);
  assert.equal(k.spent, 0.3);
});

test('computeKpis: seeded 74-row statement matches the hand count', () => {
  const seed = JSON.parse(
    readFileSync(new URL('../seed-transactions.json', import.meta.url), 'utf8'),
  ) as Array<Pick<Transaction, 'date' | 'amount' | 'type' | 'category'>>;
  assert.equal(seed.length, 74);
  const k = computeKpis(seed.map((row) => txn({ ...row, amount: Number(row.amount) })));
  // Hand count by category (see report): consumption debits 8,755.76;
  // invested 38,827 out − 22,880.60 back; peer 5,000 out / 3,000 in;
  // nine "Other" credits (pocket money, refunds, cashback) 7,998.
  assert.equal(k.income, 0);
  assert.equal(k.spent, 8755.76);
  assert.equal(k.invested, 15946.4);
  assert.equal(k.leftOver, -24702.16);
  assert.equal(k.unclassifiedIn, 7998);
  assert.deepEqual([k.neutralOut, k.neutralIn], [5000, 3000]);
  assert.equal(
    computeCategoryBreakdown(seed.map((row) => txn({ ...row, amount: Number(row.amount) })))
      .reduce((total, slice) => total + slice.total, 0)
      .toFixed(2),
    k.spentGross.toFixed(2),
  );
});

test('previousRange and percentChange', () => {
  assert.deepEqual(previousRange({ from: '2026-09-01', to: '2026-09-30' }), {
    from: '2026-08-02',
    to: '2026-08-31',
  });
  assert.equal(percentChange(80, 100), -20);
  assert.equal(percentChange(80, 0), null);
});

test('computeCategoryBreakdown: spent bucket only, sorted desc, nulls as Unknown; excludes Peer Transfers/Trading', () => {
  const rows = [
    txn({ amount: 10, type: 'debit', category: 'Food & Grocery' }),
    txn({ amount: 5, type: 'debit', category: 'Food & Grocery' }),
    txn({ amount: 20, type: 'debit', category: 'Peer Transfers' }),
    txn({ amount: 999, type: 'credit', category: 'Peer Transfers' }), // ignored
    txn({ amount: 7, type: 'debit', category: null }), // counted as Unknown
    txn({ amount: 100, type: 'debit', category: 'Trading & Investments' }), // excluded from spend breakdown
  ];
  const slices = computeCategoryBreakdown(rows);
  assert.deepEqual(
    slices.map((s) => [s.category, s.total, s.count]),
    [['Food & Grocery', 15, 2], ['Unknown', 7, 1]],
  );
  assert.deepEqual(
    slices.map((s) => Math.round(s.share * 100)),
    [68, 32],
  );
});

test('flagSource: unflagged rows return null', () => {
  assert.equal(flagSource(txn({ amount: 1, type: 'debit' }), []), null);
});

test('flagSource: flagged with no matching rule → low-confidence', () => {
  const row = txn({
    amount: 1,
    type: 'debit',
    isClarificationNeeded: true,
    particulars: 'UPIAR/1/DR/Unknown Vendor',
  });
  assert.equal(flagSource(row, [rule({ vendorPattern: 'bitcant' })]), 'low-confidence');
});

test('flagSource: matching a consistent rule → low-confidence (rule not the cause)', () => {
  const row = txn({
    amount: 1,
    type: 'debit',
    isClarificationNeeded: true,
    particulars: 'UPIAR/1/DR/BITCANT/HDFC',
  });
  assert.equal(
    flagSource(row, [rule({ vendorPattern: 'bitcant', category: 'Food & Grocery' })]),
    'low-confidence',
  );
});

test('flagSource: rule with conflicting alternates → rule-conflict (Kanishka case)', () => {
  const row = txn({
    amount: 1,
    type: 'debit',
    isClarificationNeeded: true,
    particulars: 'UPIAR/624820428810/DR/Kanishka/SBIN/9125923638',
  });
  assert.equal(
    flagSource(row, [
      rule({
        vendorPattern: 'kanishka',
        category: 'Trading & Investments',
        alternates: ['Subscriptions & Utilities'],
      }),
    ]),
    'rule-conflict',
  );
});

test('flagSource: alternates equal to own category are consistent → low-confidence', () => {
  const row = txn({
    amount: 1,
    type: 'debit',
    isClarificationNeeded: true,
    particulars: 'UPIAR/1/DR/Kanishka',
  });
  assert.equal(
    flagSource(row, [
      rule({
        vendorPattern: 'kanishka',
        category: 'Trading & Investments',
        alternates: ['Trading & Investments'],
      }),
    ]),
    'low-confidence',
  );
});

test('flagSource: multi-rule collision → rule-conflict; empty patterns never match', () => {
  const row = txn({
    amount: 1,
    type: 'debit',
    isClarificationNeeded: true,
    particulars: 'UPIAR/1/DR/SEAFOOD MARKET',
  });
  assert.equal(
    flagSource(row, [
      rule({ vendorPattern: 'seafood', category: 'Food & Grocery' }),
      rule({ vendorPattern: 'food', category: 'Peer Transfers' }),
      rule({ vendorPattern: '', category: 'Other' }), // skipped
    ]),
    'rule-conflict',
  );
});

test('flagCounts: splits flagged rows by source', () => {
  const rules = [
    rule({
      vendorPattern: 'kanishka',
      category: 'Trading & Investments',
      alternates: ['Subscriptions & Utilities'],
    }),
  ];
  const rows = [
    txn({ amount: 1, type: 'debit', isClarificationNeeded: true, particulars: 'DR/Kanishka' }),
    txn({ amount: 1, type: 'debit', isClarificationNeeded: true, particulars: 'DR/Random' }),
    txn({ amount: 1, type: 'debit', isClarificationNeeded: false, particulars: 'DR/Ok' }),
  ];
  assert.deepEqual(flagCounts(rows, rules), {
    total: 2,
    ruleConflict: 1,
    lowConfidence: 1,
  });
});

test('dateFilteredRows: date range narrows, null/undefined returns all', () => {
  const rows = [
    txn({ date: '2026-09-01', amount: 1, type: 'debit' }),
    txn({ date: '2026-09-15', amount: 2, type: 'debit' }),
    txn({ date: '2026-09-30', amount: 3, type: 'debit' }),
  ];
  assert.equal(dateFilteredRows(rows, { from: '2026-09-10', to: '2026-09-20' }).length, 1);
  assert.equal(dateFilteredRows(rows, null).length, 3);
  assert.equal(dateFilteredRows(rows, undefined).length, 3);
});

test('deriveDashboardRows: review view + source filter + category drill-down', () => {
  const rules = [
    rule({
      vendorPattern: 'kanishka',
      category: 'Trading & Investments',
      alternates: ['Subscriptions & Utilities'],
    }),
  ];
  const conflict = txn({
    amount: 10,
    type: 'debit',
    isClarificationNeeded: true,
    particulars: 'DR/Kanishka',
    category: 'Trading & Investments',
    date: '2026-09-01',
  });
  const lowConf = txn({
    amount: 20,
    type: 'debit',
    isClarificationNeeded: true,
    particulars: 'DR/Mystery',
    category: 'Other',
    date: '2026-09-02',
  });
  const clean = txn({
    amount: 30,
    type: 'debit',
    isClarificationNeeded: false,
    particulars: 'DR/Fine',
    category: 'Food & Grocery',
    date: '2026-09-03',
  });
  const all = [conflict, lowConf, clean];

  // all view: newest first by default
  const allRows = deriveDashboardRows({ transactions: all, rules, view: 'all' });
  assert.equal(allRows.length, 3);
  assert.deepEqual(
    allRows.map((r) => r.flagSource),
    [null, 'low-confidence', 'rule-conflict'],
  );

  // review view: only flagged, newest first
  const review = deriveDashboardRows({ transactions: all, rules, view: 'review' });
  assert.equal(review.length, 2);
  assert.deepEqual(review.map((r) => r.id), [lowConf.id, conflict.id]);

  // source filter
  const conflictsOnly = deriveDashboardRows({
    transactions: all,
    rules,
    view: 'review',
    reviewSource: 'rule-conflict',
  });
  assert.deepEqual(conflictsOnly.map((r) => r.id), [conflict.id]);

  // category drill-down narrows the table
  const food = deriveDashboardRows({
    transactions: all,
    rules,
    view: 'all',
    categoryFilter: 'Food & Grocery',
  });
  assert.deepEqual(food.map((r) => r.id), [clean.id]);

  // date range + review combined
  const dated = deriveDashboardRows({
    transactions: all,
    rules,
    view: 'review',
    dateRange: { from: '2026-09-02', to: '2026-09-30' },
  });
  assert.deepEqual(dated.map((r) => r.id), [lowConf.id]);
});

test('deriveDashboardRows: sort by amount honours dir, stable tie-break', () => {
  const base = {
    transactions: [
      txn({ amount: 5, type: 'debit', date: '2026-09-02' }),
      txn({ amount: 9, type: 'debit', date: '2026-09-01' }),
      txn({ amount: 5, type: 'debit', date: '2026-09-01' }),
    ],
    rules: [],
    view: 'all' as const,
  };
  const asc = deriveDashboardRows({ ...base, sort: { key: 'amount', dir: 'asc' } });
  assert.deepEqual(asc.map((r) => r.amount), [5, 5, 9]);
  // equal amounts: newer date first
  assert.deepEqual(asc.map((r) => r.date), ['2026-09-02', '2026-09-01', '2026-09-01']);

  const desc = deriveDashboardRows({ ...base, sort: { key: 'amount', dir: 'desc' } });
  assert.deepEqual(desc.map((r) => r.amount), [9, 5, 5]);

  const byDate = deriveDashboardRows({ ...base, sort: { key: 'date', dir: 'desc' } });
  assert.deepEqual(byDate.map((r) => r.date), ['2026-09-02', '2026-09-01', '2026-09-01']);
});

test('CATEGORIES stays the palette contract: every category has a color', async () => {
  const { CATEGORY_COLORS } = await import('../src/lib/chart-colors');
  for (const category of CATEGORIES as CategoryType[]) {
    assert.match(CATEGORY_COLORS[category], /^#[0-9a-f]{6}$/, category);
  }
});

test('ruleMatchCounts counts rows per rule by normalized substring, zero for unmatched rules', () => {
  const rules = [
    rule({ id: 'r-zomato', vendorPattern: 'zomato', category: 'Food & Grocery' }),
    rule({ id: 'r-groww', vendorPattern: 'groww', category: 'Trading & Investments' }),
    rule({ id: 'r-none', vendorPattern: 'nothingmatches', category: 'Other' }),
  ];
  const rows = [
    txn({ amount: 100, type: 'debit', particulars: 'UPIAR/1/DR/Zomato Ltd/HDFC' }),
    txn({ amount: 200, type: 'debit', particulars: 'UPIAR/2/DR/ZOMATO/ICIC' }),
    txn({ amount: 500, type: 'debit', particulars: 'UPIAR/3/DR/Groww/YESB' }),
    txn({ amount: 50, type: 'debit', particulars: 'UPIAR/4/DR/Kanishka/SBIN' }),
  ];
  const counts = ruleMatchCounts(rows, rules);
  assert.equal(counts.get('r-zomato'), 2);
  assert.equal(counts.get('r-groww'), 1);
  assert.equal(counts.get('r-none'), 0);
});

test('reviewState: applied / suggested / unknown / conflict, and the badge counts unknown + conflict only', () => {
  const rules = [
    rule({ id: 'r-kan', vendorPattern: 'kanishka', category: 'Trading & Investments', alternates: ['Subscriptions & Utilities'] }),
  ];
  const applied = txn({ amount: 10, type: 'debit', category: 'Food & Grocery' });
  const suggested = txn({ amount: 10, type: 'debit', category: 'Transport', isClarificationNeeded: true });
  const unknown = txn({ amount: 10, type: 'debit', category: 'Unknown', isClarificationNeeded: true });
  const conflict = txn({ amount: 10, type: 'debit', category: 'Trading & Investments', isClarificationNeeded: true, particulars: 'UPIAR/1/DR/Kanishka/SBIN/x' });
  assert.equal(reviewState(applied, rules), 'applied');
  assert.equal(reviewState(suggested, rules), 'suggested');
  assert.equal(reviewState(unknown, rules), 'unknown');
  assert.equal(reviewState(conflict, rules), 'conflict');
  assert.deepEqual(reviewCounts([applied, suggested, unknown, conflict, unknown], rules), {
    unknown: 2,
    conflict: 1,
    suggested: 1,
    needsReview: 3,
  });
});

test('computeVendorLeaderboard: groups by display vendor, biggest total first', () => {
  const rows = [
    txn({ amount: 20, type: 'debit', particulars: 'UPIAR/1/DR/ZOMATO LTD/X', category: 'Food & Grocery' }),
    txn({ amount: 30, type: 'debit', particulars: 'UPIAR/2/DR/zomato ltd/Y', category: 'Food & Grocery' }),
    txn({ amount: 40, type: 'debit', particulars: 'UPIAR/3/DR/Zomato Ltd/Z', category: 'Other' }),
    txn({ amount: 900, type: 'debit', particulars: 'POS:CROMA/PUNE', category: 'General Shopping & Electronics' }),
    txn({ amount: 5000, type: 'debit', particulars: 'UPIAR/4/DR/GROWW/X', category: 'Trading & Investments' }), // not spend
    txn({ amount: 15, type: 'credit', particulars: 'UPIAB/5/CR/ZOMATO LTD/X', category: 'Refund' }), // not spend
  ];
  const byTotal = computeVendorLeaderboard(rows);
  assert.deepEqual(byTotal.map((v) => [v.vendor, v.total, v.count]), [
    ['Croma', 900, 1],
    ['Zomato Ltd', 90, 3],
  ]);
  assert.equal(byTotal[1]!.category, 'Food & Grocery'); // majority wins
  assert.equal(computeVendorLeaderboard(rows, 1).length, 1);
});

test('computeSmallPayments: consumption under the threshold only', () => {
  const small = computeSmallPayments([
    txn({ amount: 99.99, type: 'debit', category: 'Food & Grocery' }),
    txn({ amount: 100, type: 'debit', category: 'Food & Grocery' }), // not under
    txn({ amount: 10, type: 'debit', category: 'Peer Transfers' }), // neutral
    txn({ amount: 5, type: 'credit', category: 'Refund' }),
  ]);
  assert.deepEqual([small.count, small.total, small.shareOfPayments], [1, 99.99, 0.5]);
});

test('computeNatureSplit: every consumption rupee lands in one nature', () => {
  const split = computeNatureSplit([
    txn({ amount: 10, type: 'debit', category: 'Medical' }),
    txn({ amount: 20, type: 'debit', category: 'Food & Grocery' }),
    txn({ amount: 30, type: 'debit', category: 'Travel & Trips' }),
    txn({ amount: 40, type: 'debit', category: 'Unknown' }),
    txn({ amount: 50, type: 'debit', category: null }),
    txn({ amount: 999, type: 'debit', category: 'Trading & Investments' }),
  ]);
  assert.deepEqual(split, { essential: 10, flexible: 20, discretionary: 30, unsorted: 90, total: 150 });
  for (const cat of CATEGORIES) {
    if (bucketOf({ type: 'debit', category: cat }) !== 'spent') continue;
    if (cat === 'Unknown') continue;
    // every real consumption category has a nature (Income/Refund debits are odd but allowed to be unsorted)
    if (cat === 'Income' || cat === 'Refund') continue;
    assert.ok(CATEGORY_NATURE[cat], `${cat} has no nature`);
  }
});

test('computeSpendPace: latest month vs the previous calendar month, day by day', () => {
  const rows = [
    txn({ date: '2026-08-01', amount: 100, type: 'debit', category: 'Food & Grocery' }),
    txn({ date: '2026-08-10', amount: 300, type: 'debit', category: 'General Shopping & Electronics' }),
    txn({ date: '2026-08-31', amount: 500, type: 'debit', category: 'General Shopping & Electronics' }),
    txn({ date: '2026-09-02', amount: 200, type: 'debit', category: 'Food & Grocery' }),
    txn({ date: '2026-09-05', amount: 50, type: 'credit', category: 'Food & Grocery' }), // refund
    txn({ date: '2026-09-10', amount: 9000, type: 'debit', category: 'Trading & Investments' }),
  ];
  const pace = computeSpendPace(rows, null)!;
  assert.deepEqual(pace.window, { from: '2026-09-01', to: '2026-09-30' });
  assert.equal(pace.baselineKind, 'month');
  assert.deepEqual(pace.baselineWindow, { from: '2026-08-01', to: '2026-08-31' });
  assert.equal(pace.asOf, '2026-09-10');
  assert.equal(pace.elapsed, 10);
  assert.equal(pace.totalDays, 30);
  assert.equal(pace.spent, 150);
  assert.equal(pace.baselineByNow, 400);
  assert.equal(pace.baselineTotal, 900); // Aug 31 still counts in the total
  assert.equal(pace.projected, 450);
  assert.equal(pace.points.length, 30);
  assert.equal(pace.points[9]!.current, 150);
  assert.equal(pace.points[10]!.current, null);
  assert.equal(pace.points[9]!.projection, 150);
  assert.equal(pace.points[29]!.projection, 450);
  assert.equal(pace.points[8]!.projection, null);
  assert.equal(pace.points[29]!.baseline, 400); // Aug 30, not Aug 31
});

test('computeSpendPace: no comparison when the data starts mid-way through it', () => {
  const rows = [
    txn({ date: '2026-08-05', amount: 100, type: 'debit', category: 'General Shopping & Electronics' }),
    txn({ date: '2026-09-30', amount: 100, type: 'debit', category: 'General Shopping & Electronics' }),
  ];
  const pace = computeSpendPace(rows, null)!;
  assert.equal(pace.baselineWindow, null);
  assert.equal(pace.baselineByNow, null);
  assert.equal(pace.points[0]!.baseline, null);
  assert.equal(pace.projected, null); // window complete
});

test('computeSpendPace: a custom range compares to the equal window before it', () => {
  const rows = [
    txn({ date: '2026-09-01', amount: 70, type: 'debit', category: 'General Shopping & Electronics' }),
    txn({ date: '2026-09-08', amount: 30, type: 'debit', category: 'General Shopping & Electronics' }),
    txn({ date: '2026-09-20', amount: 30, type: 'debit', category: 'General Shopping & Electronics' }),
  ];
  const pace = computeSpendPace(rows, { from: '2026-09-08', to: '2026-09-14' })!;
  assert.equal(pace.baselineKind, 'range');
  assert.deepEqual(pace.baselineWindow, { from: '2026-09-01', to: '2026-09-07' });
  assert.equal(pace.asOf, '2026-09-14');
  assert.equal(pace.spent, 30);
  assert.equal(pace.baselineByNow, 70);
  assert.equal(computeSpendPace(rows, { from: '2026-10-01', to: '2026-10-31' }), null);
});

test('computeCategoryBreakdown: ids, top vendors and the change against baseline rows', () => {
  const rows = [
    txn({ amount: 300, type: 'debit', particulars: 'UPIAR/1/DR/JIOMART/X', category: 'Food & Grocery' }),
    txn({ amount: 200, type: 'debit', particulars: 'UPIAR/2/DR/SWIGGY/X', category: 'Food & Grocery' }),
    txn({ amount: 50, type: 'debit', particulars: 'UPIAR/3/DR/ZEPTO/X', category: 'Food & Grocery' }),
    txn({ amount: 900, type: 'debit', particulars: 'POS:INDIGO/DEL', category: 'Travel & Trips' }),
  ];
  const baseline = [
    txn({ amount: 100, type: 'debit', particulars: 'UPIAR/4/DR/JIOMART/X', category: 'Food & Grocery' }),
    txn({ amount: 40, type: 'debit', particulars: 'UPIAR/5/DR/OLA/X', category: 'Transport' }), // not in this period
  ];
  const slices = computeCategoryBreakdown(rows, baseline);
  assert.deepEqual(slices.map((s) => [s.category, s.prevTotal]), [
    ['Travel & Trips', 0], // new this period
    ['Food & Grocery', 100],
  ]);
  const food = slices[1]!;
  assert.deepEqual(food.topVendors, ['Jiomart', 'Swiggy']);
  assert.equal(food.ids.length, 3);
  assert.equal(computeCategoryBreakdown(rows)[0]!.prevTotal, null); // no baseline given
});

test('computeHabits: 3+ payments, median visit, most often first', () => {
  const chai = (amount: number) =>
    txn({ amount, type: 'debit', particulars: 'UPIAR/1/DR/CHAI STALL/X', category: 'Daily Expenses' });
  const rows = [
    chai(20), chai(20), chai(60), chai(20), // 4 visits, median 20
    ...[300, 100, 200].map((amount) =>
      txn({ amount, type: 'debit', particulars: 'UPIAR/2/DR/JIOMART/X', category: 'Food & Grocery' }),
    ), // 3 visits, median 200
    txn({ amount: 5000, type: 'debit', particulars: 'POS:CROMA/PUNE', category: 'General Shopping & Electronics' }),
    txn({ amount: 40, type: 'debit', particulars: 'UPIAR/3/DR/OLA/X', category: 'Transport' }),
    txn({ amount: 40, type: 'debit', particulars: 'UPIAR/3/DR/OLA/X', category: 'Transport' }), // only twice
  ];
  const habits = computeHabits(rows);
  assert.deepEqual(habits.map((h) => [h.vendor, h.count, h.typical, h.total]), [
    ['Chai Stall', 4, 20, 120],
    ['Jiomart', 3, 200, 600],
  ]);
  assert.equal(computeHabits(rows, 2).length, 3);
  assert.equal(computeHabits(rows, 3, 1).length, 1);
});

test('computeBiggestPayments: spent rows only, largest first', () => {
  const rows = [
    txn({ amount: 100, type: 'debit', category: 'Food & Grocery' }),
    txn({ amount: 900, type: 'debit', category: 'Travel & Trips' }),
    txn({ amount: 50000, type: 'debit', category: 'Trading & Investments' }), // not spending
    txn({ amount: 8000, type: 'credit', category: 'Income' }),
    txn({ amount: 400, type: 'debit', category: 'Medical' }),
  ];
  assert.deepEqual(computeBiggestPayments(rows, 2).map((r) => r.amount), [900, 400]);
});

test('comparisonWindows: month → previous month, range → equal window, null when uncovered', () => {
  const covered = [{ date: '2026-08-01' }, { date: '2026-09-25' }];
  const month = comparisonWindows(covered, { from: '2026-09-01', to: '2026-09-30' })!;
  assert.equal(month.baselineKind, 'month');
  assert.deepEqual(month.baselineWindow, { from: '2026-08-01', to: '2026-08-31' });

  const range = comparisonWindows(covered, { from: '2026-09-08', to: '2026-09-14' })!;
  assert.equal(range.baselineKind, 'range');
  assert.deepEqual(range.baselineWindow, { from: '2026-09-01', to: '2026-09-07' });

  // Data starts mid-August: August isn't fully covered, so no baseline.
  const partial = [{ date: '2026-08-05' }, { date: '2026-09-25' }];
  assert.equal(comparisonWindows(partial, { from: '2026-09-01', to: '2026-09-30' })!.baselineWindow, null);

  // No range picked: the latest month in the data.
  assert.deepEqual(comparisonWindows(covered, null)!.window, { from: '2026-09-01', to: '2026-09-30' });
  assert.equal(comparisonWindows([], null), null);
  assert.equal(comparisonWindows(covered, { from: '2026-12-01', to: '2026-12-31' }), null);
});
