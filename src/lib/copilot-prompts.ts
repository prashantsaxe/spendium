import type { Transaction } from '@/db/schema';
import { formatFullDay, formatInr } from './format';
import { sanitizeForLlm } from './sanitize-for-llm';

/**
 * Chat prefill for "ask the copilot about this row". The chat route sends
 * the user's message to the model verbatim, so a prefill must never carry
 * raw particulars: it uses the same sanitized text the pipeline sends.
 */
export function askAboutRowPrompt(
  txn: Pick<Transaction, 'particulars' | 'amount' | 'date' | 'category' | 'isClarificationNeeded'>,
): string {
  const safe = sanitizeForLlm(txn) || 'this transaction';
  const when = formatFullDay(txn.date);
  if (txn.isClarificationNeeded || txn.category === 'Unknown') {
    return `"${safe}" (${formatInr(txn.amount)} on ${when}) should be `;
  }
  return `Why is "${safe}" (${when}) categorised as ${txn.category ?? 'uncategorised'}?`;
}
