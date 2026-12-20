import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sanitizeForLlm } from '../src/lib/sanitize-for-llm';
import { parseUnionFixture, UNION_FIXTURE_SKIP } from './helpers/union-fixture';

test('DMRCUPI@mairte -> includes dmrcupi, no @ no long digit runs', () => {
  const out = sanitizeForLlm({ particulars: 'DMRCUPI@mairte' });
  assert.ok(!out.includes('@'));
  assert.ok(out.toLowerCase().includes('dmrcupi'));
  assert.doesNotMatch(out, /\d{9,}/);
});

test('phone-handle and qr-handle cases', () => {
  assert.equal(sanitizeForLlm({ particulars: '9125923638@ib' }), 'phone-handle');
  const out = sanitizeForLlm({ particulars: 'Q607384895@yb' });
  assert.ok(!out.includes('@'));
  assert.ok(out.includes('qr-handle') || out.toLowerCase().includes('q607384895') === false);
});

test('no raw handles or 9+ digit sequences survive in fixture', { skip: UNION_FIXTURE_SKIP }, () => {
  const parsed = parseUnionFixture();
  for (const txn of parsed.transactions) {
    const out = sanitizeForLlm(txn);
    assert.ok(!out.includes('@'), `@ leaked in "${out}"`);
    assert.doesNotMatch(out, /\d{9,}/, `long digits leaked in "${out}"`);
  }
});