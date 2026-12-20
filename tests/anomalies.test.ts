import assert from 'node:assert/strict';
import test from 'node:test';
import {
  detectAnomalies,
  detectDuplicateCharges,
  detectRecurringSubscriptions,
  detectSpendOutliers,
  type AnomalyRow,
} from '../src/lib/anomalies';

test('detectDuplicateCharges flags identical vendor+amount debits within 48h', () => {
  const rows: AnomalyRow[] = [
    { id: '1', date: '2026-10-01', particulars: 'UPI/SWIGGY/111/DR', amount: 450, type: 'debit', category: 'Food & Grocery' },
    { id: '2', date: '2026-10-02', particulars: 'UPI/SWIGGY/222/DR', amount: 450, type: 'debit', category: 'Food & Grocery' },
    { id: '3', date: '2026-10-15', particulars: 'UPI/SWIGGY/333/DR', amount: 450, type: 'debit', category: 'Food & Grocery' },
  ];
  const dups = detectDuplicateCharges(rows);
  assert.equal(dups.length, 1);
  assert.deepEqual(dups[0]!.rowIds, ['1', '2']);
  assert.equal(dups[0]!.daysApart, 1);
});

test('detectRecurringSubscriptions detects monthly steady-amount debits', () => {
  const rows: AnomalyRow[] = [
    { id: '1', date: '2026-09-06', particulars: 'UPI/NETFLIX/111/DR', amount: 649, type: 'debit', category: 'Subscriptions & Utilities' },
    { id: '2', date: '2026-10-06', particulars: 'UPI/NETFLIX/222/DR', amount: 649, type: 'debit', category: 'Subscriptions & Utilities' },
    { id: '3', date: '2026-11-06', particulars: 'UPI/NETFLIX/333/DR', amount: 649, type: 'debit', category: 'Subscriptions & Utilities' },
  ];
  const subs = detectRecurringSubscriptions(rows);
  assert.equal(subs.length, 1);
  assert.equal(subs[0]!.occurrences, 3);
  assert.equal(subs[0]!.averageAmount, 649);
});

test('detectSpendOutliers flags extreme debit spikes using modified z-score', () => {
  const rows: AnomalyRow[] = [
    { id: '1', date: '2026-10-01', particulars: 'UPI/SWIGGY/1/DR', amount: 300, type: 'debit', category: 'Food & Grocery' },
    { id: '2', date: '2026-10-02', particulars: 'UPI/SWIGGY/2/DR', amount: 320, type: 'debit', category: 'Food & Grocery' },
    { id: '3', date: '2026-10-03', particulars: 'UPI/SWIGGY/3/DR', amount: 310, type: 'debit', category: 'Food & Grocery' },
    { id: '4', date: '2026-10-04', particulars: 'UPI/SWIGGY/4/DR', amount: 290, type: 'debit', category: 'Food & Grocery' },
    { id: '5', date: '2026-10-05', particulars: 'UPI/SWIGGY/5/DR', amount: 305, type: 'debit', category: 'Food & Grocery' },
    { id: '6', date: '2026-10-06', particulars: 'UPI/BANQUET/6/DR', amount: 4200, type: 'debit', category: 'Food & Grocery' },
  ];
  const outliers = detectSpendOutliers(rows);
  assert.equal(outliers.length, 1);
  assert.equal(outliers[0]!.rowId, '6');

  const combined = detectAnomalies(rows);
  assert.equal(combined.totalCount, 1);
});
