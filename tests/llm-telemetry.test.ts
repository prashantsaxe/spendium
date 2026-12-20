import assert from 'node:assert/strict';
import test from 'node:test';
import {
  emitLlmTelemetry,
  estimateCostUsd,
  extractTokenUsage,
} from '../src/lib/llm-telemetry';

test('estimateCostUsd computes cost for known models and returns undefined otherwise', () => {
  const cost = estimateCostUsd('gemini-3.5-flash-lite', 1000, 500);
  assert.equal(cost, 0.0003);
  assert.equal(estimateCostUsd('unknown-model-xyz', 1000, 500), undefined);
  assert.equal(estimateCostUsd('gemini-3.5-flash-lite', undefined, undefined), undefined);
});

test('extractTokenUsage handles both AI SDK v7 and legacy usage shapes', () => {
  assert.deepEqual(extractTokenUsage({ usage: { inputTokens: 120, outputTokens: 45 } }), {
    inputTokens: 120,
    outputTokens: 45,
  });
  assert.deepEqual(extractTokenUsage({ usage: { promptTokens: 80, completionTokens: 20 } }), {
    inputTokens: 80,
    outputTokens: 20,
  });
  assert.deepEqual(extractTokenUsage({}), {});
});

test('emitLlmTelemetry emits structured JSON line with event and timestamp', () => {
  const lines: string[] = [];
  emitLlmTelemetry(
    {
      label: 'categorize',
      provider: 'gemini',
      model: 'gemini-3.5-flash-lite',
      attempt: 1,
      fallbackUsed: false,
      durationMs: 412,
      outcome: 'success',
      inputTokens: 500,
      outputTokens: 100,
      estimatedCostUsd: 0.00009,
    },
    (line) => lines.push(line),
  );
  assert.equal(lines.length, 1);
  const parsed = JSON.parse(lines[0]!);
  assert.equal(parsed.event, 'llm_call');
  assert.equal(parsed.provider, 'gemini');
  assert.equal(parsed.durationMs, 412);
  assert.ok(typeof parsed.timestamp === 'string');
});
