import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseTransactionPatch } from '../src/lib/transaction-patch';

test('legacy { id, category } normalises to ids and clears the review flag', () => {
  const r = parseTransactionPatch({ id: 't1', category: 'Food & Grocery' });
  assert.deepEqual(r, {
    ok: true,
    ids: ['t1'],
    legacy: true,
    update: { category: 'Food & Grocery', isClarificationNeeded: false },
  });
});

test('bulk ids are de-duplicated', () => {
  const r = parseTransactionPatch({ ids: ['a', 'b', 'a'], category: 'Transport' });
  assert.ok(r.ok);
  assert.deepEqual(r.ids, ['a', 'b']);
  assert.equal(r.legacy, false);
});

test('an explicit flag wins over the category default (undo path)', () => {
  const r = parseTransactionPatch({
    ids: ['a'],
    category: 'Unknown',
    isClarificationNeeded: true,
  });
  assert.ok(r.ok);
  assert.deepEqual(r.update, { category: 'Unknown', isClarificationNeeded: true });
});

test('notes: trimmed, empty becomes null; tags keep their casing, case-insensitive dupes dropped', () => {
  const r = parseTransactionPatch({
    ids: ['a'],
    userNotes: '   ',
    tags: ['SMS Charges', 'sms charges ', 'Goa'],
  });
  assert.ok(r.ok);
  assert.deepEqual(r.update, { userNotes: null, tags: ['SMS Charges', 'Goa'] });
});

test('notes/tags alone do not touch category or the flag', () => {
  const r = parseTransactionPatch({ ids: ['a'], userNotes: 'canteen' });
  assert.ok(r.ok);
  assert.deepEqual(r.update, { userNotes: 'canteen' });
});

test('rejects: nothing to update, both id and ids, unknown category, unknown keys, too many tags', () => {
  for (const body of [
    { ids: ['a'] },
    { id: 'a', ids: ['b'], category: 'Other' },
    { ids: ['a'], category: 'Groceries' },
    { ids: ['a'], category: 'Other', userId: 'someone-else' },
    { ids: ['a'], tags: Array.from({ length: 13 }, (_, i) => `t${i}`) },
    { ids: [], category: 'Other' },
    null,
  ]) {
    assert.equal(parseTransactionPatch(body).ok, false, JSON.stringify(body));
  }
});
