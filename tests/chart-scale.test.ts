import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compactInr, niceTicks } from '../src/lib/chart-scale';

test('niceTicks: human steps that cover the max', () => {
  assert.deepEqual(niceTicks(1950), [0, 500, 1000, 1500, 2000]);
  assert.deepEqual(niceTicks(90), [0, 25, 50, 75, 100]);
  assert.deepEqual(niceTicks(0), [0]);
});

test('compactInr: k and lakh', () => {
  assert.deepEqual([0, 450, 1500, 12000, 150000].map(compactInr), ['₹0', '₹450', '₹1.5k', '₹12k', '₹1.5L']);
});
