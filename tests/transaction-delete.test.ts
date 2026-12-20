import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MAX_DELETE_IDS, parseTransactionDelete } from '../src/lib/transaction-delete';

test('one id (legacy shape) and many ids, de-duplicated', () => {
  assert.deepEqual(parseTransactionDelete({ id: 'a' }), { ok: true, kind: 'ids', ids: ['a'] });
  assert.deepEqual(parseTransactionDelete({ ids: ['a', 'b', 'a'] }), { ok: true, kind: 'ids', ids: ['a', 'b'] });
});

test('one upload by statement id', () => {
  assert.deepEqual(parseTransactionDelete({ statementId: 's1' }), { ok: true, kind: 'statement', statementId: 's1' });
});

test('rejects empty, oversized, mixed and malformed bodies', () => {
  const bad: unknown[] = [
    null,
    [],
    'a',
    {},
    { ids: [] },
    { ids: 'a' },
    { ids: ['a', 7] },
    { ids: [''] },
    { ids: Array.from({ length: MAX_DELETE_IDS + 1 }, (_, i) => `id${i}`) },
    { id: 'a', ids: ['b'] },
    { id: 'a', statementId: 's' },
    { all: true },
    { id: 'x'.repeat(65) },
  ];
  for (const body of bad) assert.equal(parseTransactionDelete(body).ok, false, JSON.stringify(body)?.slice(0, 60));
});
