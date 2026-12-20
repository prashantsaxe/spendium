import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Transaction } from '../src/db/schema';
import { diffTransactions, summarizeChanges, undoRequests } from '../src/lib/change-diff';
import {
  EMPTY_FILTERS,
  activeFilterCount,
  collectTags,
  filterTableRows,
  sortTableRows,
  totalsFor,
} from '../src/lib/table-filters';

let seq = 0;
function txn(o: Partial<Transaction> & { amount: number }): Transaction {
  seq += 1;
  return {
    id: `t${seq}`,
    statementId: 's1',
    userId: 'u1',
    date: '2026-09-10',
    particulars: 'UPIAR/1/DR/SAMPLE/SBIN/x',
    type: 'debit',
    category: 'Other',
    tags: [],
    isClarificationNeeded: false,
    userNotes: null,
    sortOrder: null,
    ...o,
  } as Transaction;
}

const rows = [
  txn({ id: 'a', amount: 40, particulars: 'UPIAR/1/DR/BITCANT/HDFC/x', category: 'Food & Grocery', tags: ['college'] }),
  txn({ id: 'b', amount: 500, particulars: 'UPIAR/2/DR/GROWW IN/HDFC/x', category: 'Trading & Investments', date: '2026-09-12' }),
  txn({ id: 'c', amount: 900, type: 'credit', particulars: 'UPIAB/3/CR/JAYSHREE/UBIN/x', category: 'Unknown', isClarificationNeeded: true, date: '2026-09-02' }),
  txn({ id: 'd', amount: 120, particulars: 'UPIAR/4/DR/Modifue/YESB/x', category: 'Transport', isClarificationNeeded: true, userNotes: 'petrol for trip', tags: ['trip', 'college'] }),
];

test('filterTableRows: search spans vendor, raw text, category, notes and tags; all terms must match', () => {
  const ids = (f: Partial<typeof EMPTY_FILTERS>) =>
    filterTableRows(rows, [], { ...EMPTY_FILTERS, ...f }).map((r) => r.id);
  assert.deepEqual(ids({ query: 'groww' }), ['b']);
  assert.deepEqual(ids({ query: 'petrol trip' }), ['d']);
  assert.deepEqual(ids({ query: 'food' }), ['a']);
  assert.deepEqual(ids({ type: 'credit' }), ['c']);
  assert.deepEqual(ids({ categories: ['Transport', 'Food & Grocery'] }), ['a', 'd']);
  assert.deepEqual(ids({ tags: ['college'] }), ['a', 'd']);
  assert.deepEqual(ids({ status: 'needs-review' }), ['c']);
  assert.deepEqual(ids({ status: 'suggested' }), ['d']);
  assert.deepEqual(ids({ ids: ['b', 'c'] }), ['b', 'c']);
  assert.equal(filterTableRows(rows, [], EMPTY_FILTERS)[0]!.vendor, 'Bitcant');
});

test('sortTableRows and activeFilterCount and collectTags', () => {
  const all = filterTableRows(rows, [], EMPTY_FILTERS);
  assert.deepEqual(sortTableRows(all, { key: 'amount', dir: 'desc' }).map((r) => r.id), ['c', 'b', 'd', 'a']);
  assert.deepEqual(sortTableRows(all, { key: 'date', dir: 'asc' }).map((r) => r.id)[0], 'c');
  assert.deepEqual(sortTableRows(all, { key: 'vendor', dir: 'asc' }).map((r) => r.vendor), ['Bitcant', 'Groww In', 'Jayshree', 'Modifue']);
  assert.equal(activeFilterCount(EMPTY_FILTERS), 0);
  assert.equal(activeFilterCount({ ...EMPTY_FILTERS, query: ' x ', tags: ['a'], ids: [] }), 3);
  assert.deepEqual(collectTags(rows), ['college', 'trip']);
});

test('diffTransactions + summarizeChanges + undoRequests round-trip a bulk recategorisation', () => {
  const after = rows.map((r) =>
    r.id === 'c' || r.id === 'd'
      ? { ...r, category: 'Food & Grocery' as const, isClarificationNeeded: false }
      : r.id === 'a'
        ? { ...r, userNotes: 'canteen' }
        : r,
  );
  const changes = diffTransactions(rows, after);
  assert.deepEqual(changes.map((c) => c.id), ['a', 'c', 'd']);
  const summary = summarizeChanges(changes);
  assert.deepEqual(summary.movedTo, [{ category: 'Food & Grocery', count: 2 }]);
  assert.equal(summary.annotated, 1);
  const undo = undoRequests(changes);
  assert.equal(undo.length, 3);
  const forC = undo.find((u) => u.ids.includes('c'))!;
  assert.deepEqual(forC, { ids: ['c'], category: 'Unknown', isClarificationNeeded: true, userNotes: null, tags: [] });
  assert.deepEqual(diffTransactions(rows, rows), []);
});

test('totalsFor sums debits and credits separately to the paisa', () => {
  assert.deepEqual(totalsFor([
    { type: 'debit', amount: 0.1 },
    { type: 'debit', amount: 0.2 },
    { type: 'credit', amount: 900 },
  ]), { count: 3, debit: 0.3, credit: 900 });
});
