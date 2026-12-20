import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Transaction } from '../src/db/schema';
import { buildReviewQueue } from '../src/lib/review-queue';

let seq = 0;
function txn(o: Partial<Transaction> & { particulars: string; amount: number }): Transaction {
  seq += 1;
  return {
    id: `t${seq}`,
    statementId: 's',
    userId: 'u',
    date: '2026-09-10',
    type: 'debit',
    category: 'Unknown',
    tags: [],
    isClarificationNeeded: true,
    userNotes: null,
    sortOrder: null,
    ...o,
  } as Transaction;
}
const upi = (name: string) => `UPIAR/1/DR/${name}/SBIN/x@ib`;

test('groups flagged rows by vendor; repeat or big vendors are worth a rule', () => {
  const q = buildReviewQueue(
    [
      txn({ particulars: upi('Kanishka'), amount: 20, date: '2026-09-02' }),
      txn({ particulars: upi('KANISHKA'), amount: 30, date: '2026-09-05' }),
      txn({ particulars: upi('kanishka'), amount: 40, date: '2026-09-09' }), // 3 payments
      txn({ particulars: upi('Croma'), amount: 2400 }), // one big payment
      txn({ particulars: upi('Ravi'), amount: 300 }), // one-off
      txn({ particulars: upi('Swiggy'), amount: 99, isClarificationNeeded: false, category: 'Food & Grocery' }), // settled
    ],
    [],
  );
  assert.deepEqual(q.vendors.map((g) => [g.vendor, g.count, g.total]), [
    ['Croma', 1, 2400],
    ['Kanishka', 3, 90],
  ]);
  assert.deepEqual([q.vendors[1]!.firstDate, q.vendors[1]!.lastDate], ['2026-09-02', '2026-09-09']);
  assert.deepEqual(q.oneOffs.map((r) => r.amount), [300]);
  assert.equal(q.oneOffTotal, 300);
  assert.equal(q.overflow, 0);
});

test('one-tap guess only when every suggested row agrees', () => {
  const agree = buildReviewQueue(
    [1, 2, 3].map(() => txn({ particulars: upi('Uber'), amount: 400, category: 'Transport' })),
    [],
  );
  assert.equal(agree.vendors[0]!.state, 'suggested');
  assert.equal(agree.vendors[0]!.guess, 'Transport');
  const split = buildReviewQueue(
    [
      txn({ particulars: upi('Uber'), amount: 600, category: 'Transport' }),
      txn({ particulars: upi('Uber'), amount: 600, category: 'Travel & Trips' }),
    ],
    [],
  );
  assert.equal(split.vendors[0]!.guess, null);
});

test('rule conflicts outrank unknowns and list the disagreeing categories', () => {
  const q = buildReviewQueue(
    [txn({ particulars: upi('Bitcant'), amount: 1500, category: 'Food & Grocery' })],
    [{ id: 'r', vendorPattern: 'bitcant', category: 'Food & Grocery', confidence: 1, alternates: ['Other'] }],
  );
  assert.equal(q.vendors[0]!.state, 'conflict');
  assert.deepEqual(q.vendors[0]!.conflicting, ['Food & Grocery', 'Other']);
});

test('caps at 10 vendors, counts the overflow, keeps short names out of rules', () => {
  const rows = Array.from({ length: 12 }, (_, i) =>
    txn({ particulars: upi(`Vendor${String.fromCharCode(65 + i)}`), amount: 1000 + i }),
  );
  rows.push(txn({ particulars: upi('AB'), amount: 5000 }));
  const q = buildReviewQueue(rows, []);
  assert.equal(q.vendors.length, 10);
  assert.equal(q.overflow, 2);
  assert.equal(q.vendors[0]!.vendor, 'VendorL');
  assert.deepEqual(q.oneOffs.map((r) => r.amount), [5000]); // "ab" is too short for a rule
});
