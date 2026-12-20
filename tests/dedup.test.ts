import assert from 'node:assert/strict';
import test from 'node:test';
import { computeFileHash, computeTransactionFingerprints } from '../src/lib/dedup';

test('computeFileHash returns deterministic SHA-256 hex digest', () => {
  const a = computeFileHash(new TextEncoder().encode('%PDF-1.4 statement-a'));
  const b = computeFileHash(new TextEncoder().encode('%PDF-1.4 statement-a'));
  const c = computeFileHash(new TextEncoder().encode('%PDF-1.4 statement-b'));

  assert.equal(a.length, 64);
  assert.equal(a, b);
  assert.notEqual(a, c);
});

test('computeTransactionFingerprints differentiates same-day identical charges', () => {
  const rows = [
    { date: '2026-10-01', type: 'debit' as const, amount: 120, particulars: 'UPI/CAFE/111/DR' },
    { date: '2026-10-01', type: 'debit' as const, amount: 120, particulars: 'UPI/CAFE/111/DR' },
  ];
  const [first, second] = computeTransactionFingerprints(rows);
  assert.ok(first && second);
  assert.notEqual(first, second);
});

test('computeTransactionFingerprints matches overlapping statements identically', () => {
  const month1 = [
    { date: '2026-10-01', type: 'debit' as const, amount: 340, particulars: 'UPI/SWIGGY/123/DR' },
    { date: '2026-10-05', type: 'debit' as const, amount: 5000, particulars: 'UPI/GROWW/456/DR' },
  ];
  const overlap = [
    { date: '2026-10-05', type: 'debit' as const, amount: 5000, particulars: 'UPI/GROWW/456/DR' },
    { date: '2026-11-01', type: 'debit' as const, amount: 360, particulars: 'UPI/SWIGGY/789/DR' },
  ];
  const fp1 = computeTransactionFingerprints(month1);
  const fp2 = computeTransactionFingerprints(overlap);

  assert.equal(fp1[1], fp2[0]);
  assert.notEqual(fp1[0], fp2[1]);
});
