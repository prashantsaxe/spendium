import { normalizeMatchKey } from './parse-statement';
import { vendorName } from './vendor';

function anomalyVendorKey(particulars: string): string {
  const extracted = vendorName(particulars);
  if (extracted && /[a-z]/i.test(extracted)) {
    return normalizeMatchKey(extracted);
  }
  return normalizeMatchKey(
    particulars
      .replace(/\b(?:UPI|DR|CR|NEFT|IMPS|RTGS|POS|PCI|PCD)\b/gi, ' ')
      .replace(/\d+/g, ' '),
  );
}

export interface AnomalyRow {
  id: string;
  date: string;
  particulars: string;
  amount: number;
  type: 'debit' | 'credit';
  category: string | null;
}

export type AnomalyKind = 'duplicate_charge' | 'recurring_subscription' | 'spend_outlier';

export interface DuplicateChargeAnomaly {
  kind: 'duplicate_charge';
  vendorKey: string;
  amount: number;
  dates: [string, string];
  rowIds: [string, string];
  daysApart: number;
}

export interface RecurringSubscriptionAnomaly {
  kind: 'recurring_subscription';
  vendorKey: string;
  averageAmount: number;
  occurrences: number;
  averageIntervalDays: number;
  rowIds: string[];
  lastDate: string;
}

export interface SpendOutlierAnomaly {
  kind: 'spend_outlier';
  category: string;
  rowId: string;
  date: string;
  amount: number;
  median: number;
  modifiedZScore: number;
  particulars: string;
}

export type Anomaly =
  | DuplicateChargeAnomaly
  | RecurringSubscriptionAnomaly
  | SpendOutlierAnomaly;

const DAY_MS = 24 * 60 * 60 * 1000;

function toEpochMs(isoDate: string): number {
  return Date.parse(`${isoDate}T00:00:00Z`);
}

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) {
    return (sorted[mid - 1]! + sorted[mid]!) / 2;
  }
  return sorted[mid]!;
}

/**
 * Duplicate charges: same normalized vendor, same debit amount, within 48 hours.
 */
export function detectDuplicateCharges(
  rows: readonly AnomalyRow[],
  maxDaysApart = 2,
): DuplicateChargeAnomaly[] {
  const debits = rows
    .filter((r) => r.type === 'debit' && r.amount > 0)
    .map((r) => ({ row: r, key: anomalyVendorKey(r.particulars), ts: toEpochMs(r.date) }))
    .filter((e) => e.key.length >= 3 && !Number.isNaN(e.ts))
    .sort((a, b) => a.ts - b.ts);

  const byBucket = new Map<string, typeof debits>();
  for (const entry of debits) {
    const bucket = `${entry.key}|${entry.row.amount.toFixed(2)}`;
    const list = byBucket.get(bucket) ?? [];
    list.push(entry);
    byBucket.set(bucket, list);
  }

  const out: DuplicateChargeAnomaly[] = [];
  for (const list of byBucket.values()) {
    for (let i = 1; i < list.length; i += 1) {
      const prev = list[i - 1]!;
      const curr = list[i]!;
      const daysApart = Math.round((curr.ts - prev.ts) / DAY_MS);
      if (daysApart >= 0 && daysApart <= maxDaysApart) {
        out.push({
          kind: 'duplicate_charge',
          vendorKey: curr.key,
          amount: curr.row.amount,
          dates: [prev.row.date, curr.row.date],
          rowIds: [prev.row.id, curr.row.id],
          daysApart,
        });
      }
    }
  }
  return out;
}

/**
 * Recurring subscriptions: debits to the same normalized vendor occurring at
 * least `minOccurrences` times with roughly monthly intervals (25–35 days) and
 * consistent amounts (within ±10% of the mean).
 */
export function detectRecurringSubscriptions(
  rows: readonly AnomalyRow[],
  minOccurrences = 3,
): RecurringSubscriptionAnomaly[] {
  const byVendor = new Map<string, Array<{ row: AnomalyRow; ts: number }>>();
  for (const row of rows) {
    if (row.type !== 'debit' || row.amount <= 0) continue;
    const key = anomalyVendorKey(row.particulars);
    const ts = toEpochMs(row.date);
    if (key.length < 3 || Number.isNaN(ts)) continue;
    const list = byVendor.get(key) ?? [];
    list.push({ row, ts });
    byVendor.set(key, list);
  }

  const out: RecurringSubscriptionAnomaly[] = [];
  for (const [vendorKey, entries] of byVendor) {
    if (entries.length < minOccurrences) continue;
    entries.sort((a, b) => a.ts - b.ts);

    const intervals: number[] = [];
    for (let i = 1; i < entries.length; i += 1) {
      intervals.push((entries[i]!.ts - entries[i - 1]!.ts) / DAY_MS);
    }
    const monthlyIntervals = intervals.every((d) => d >= 25 && d <= 35);
    if (!monthlyIntervals) continue;

    const amounts = entries.map((e) => e.row.amount);
    const meanAmount = amounts.reduce((sum, a) => sum + a, 0) / amounts.length;
    const stableAmount = amounts.every((a) => Math.abs(a - meanAmount) <= meanAmount * 0.1);
    if (!stableAmount) continue;

    const avgInterval = intervals.reduce((sum, d) => sum + d, 0) / intervals.length;
    out.push({
      kind: 'recurring_subscription',
      vendorKey,
      averageAmount: Number(meanAmount.toFixed(2)),
      occurrences: entries.length,
      averageIntervalDays: Number(avgInterval.toFixed(1)),
      rowIds: entries.map((e) => e.row.id),
      lastDate: entries[entries.length - 1]!.row.date,
    });
  }
  return out;
}

/**
 * Spend outliers: per-category debit spikes using the modified z-score
 * (0.6745 * (x - median) / MAD). Requires at least `minSamples` debits in the
 * category to avoid noisy flags on sparse data.
 */
export function detectSpendOutliers(
  rows: readonly AnomalyRow[],
  options: { minSamples?: number; zThreshold?: number } = {},
): SpendOutlierAnomaly[] {
  const minSamples = options.minSamples ?? 5;
  const zThreshold = options.zThreshold ?? 3.5;

  const byCategory = new Map<string, AnomalyRow[]>();
  for (const row of rows) {
    if (row.type !== 'debit' || row.amount <= 0 || !row.category) continue;
    if (row.category === 'Unknown' || row.category === 'Income' || row.category === 'Refund') {
      continue;
    }
    const list = byCategory.get(row.category) ?? [];
    list.push(row);
    byCategory.set(row.category, list);
  }

  const out: SpendOutlierAnomaly[] = [];
  for (const [category, catRows] of byCategory) {
    if (catRows.length < minSamples) continue;
    const amounts = catRows.map((r) => r.amount);
    const med = median(amounts);
    const absDevs = amounts.map((a) => Math.abs(a - med));
    const mad = median(absDevs);
    if (mad === 0) continue;

    for (const row of catRows) {
      const z = (0.6745 * (row.amount - med)) / mad;
      if (z >= zThreshold && row.amount > med) {
        out.push({
          kind: 'spend_outlier',
          category,
          rowId: row.id,
          date: row.date,
          amount: row.amount,
          median: Number(med.toFixed(2)),
          modifiedZScore: Number(z.toFixed(2)),
          particulars: row.particulars,
        });
      }
    }
  }
  return out.sort((a, b) => b.modifiedZScore - a.modifiedZScore);
}

export interface AnomalyReport {
  duplicates: DuplicateChargeAnomaly[];
  subscriptions: RecurringSubscriptionAnomaly[];
  outliers: SpendOutlierAnomaly[];
  totalCount: number;
}

export function detectAnomalies(rows: readonly AnomalyRow[]): AnomalyReport {
  const duplicates = detectDuplicateCharges(rows);
  const subscriptions = detectRecurringSubscriptions(rows);
  const outliers = detectSpendOutliers(rows);
  return {
    duplicates,
    subscriptions,
    outliers,
    totalCount: duplicates.length + subscriptions.length + outliers.length,
  };
}
