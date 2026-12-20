import { createHash } from 'node:crypto';
import { normalizeMatchKey } from './parse-statement';

export interface FingerprintInput {
  date: string;
  type: 'debit' | 'credit';
  amount: number;
  particulars: string;
  matchKey?: string;
}

/**
 * SHA-256 hex digest of raw uploaded PDF bytes.
 * Used to short-circuit exact re-uploads before running LLM categorization.
 */
export function computeFileHash(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

/**
 * Build deterministic per-row fingerprints for idempotent ingestion.
 *
 * Includes a 0-based `occurrenceIndex` within the statement for identical
 * `(date, type, amount, matchKey)` tuples so two legitimate identical charges
 * on the same day (e.g. two ₹120 coffees) receive distinct fingerprints, while
 * re-uploading the same or overlapping monthly statement produces matching
 * fingerprints that Postgres can skip via `onConflictDoNothing`.
 */
export function computeTransactionFingerprints(
  rows: readonly FingerprintInput[],
): string[] {
  const seen = new Map<string, number>();
  return rows.map((row) => {
    const key = row.matchKey ?? normalizeMatchKey(row.particulars);
    const base = `${row.date}|${row.type}|${row.amount.toFixed(2)}|${key}`;
    const occurrence = seen.get(base) ?? 0;
    seen.set(base, occurrence + 1);
    return createHash('sha256').update(`${base}|${occurrence}`).digest('hex');
  });
}
