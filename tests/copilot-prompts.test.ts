import assert from 'node:assert/strict';
import { test } from 'node:test';
import { askAboutRowPrompt } from '../src/lib/copilot-prompts';

test('askAboutRowPrompt never carries raw handles or long digit runs', () => {
  const prompt = askAboutRowPrompt({
    particulars: 'UPIAR/626125487845/DR/Kanishka/SBIN/ 9125923638@ib',
    amount: 12,
    date: '2026-09-25',
    category: 'Unknown',
    isClarificationNeeded: true,
  });
  assert.ok(!prompt.includes('9125923638'), prompt);
  assert.ok(!prompt.includes('626125487845'), prompt);
  assert.ok(!prompt.includes('@ib'), prompt);
  assert.ok(prompt.includes('Kanishka'));
  assert.ok(prompt.endsWith('should be '));
});
