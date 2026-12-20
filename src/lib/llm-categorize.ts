import { NoObjectGeneratedError, Output, generateText } from 'ai';
import { z } from 'zod';
import { CATEGORIES, isSmallUpiDebit, type CategoryType } from './categories';
import { hasLlmProviders, withLlmFallback } from './llm-provider';
import type { MatchedTransaction } from './match-rules';
import { sanitizeForLlm } from './sanitize-for-llm';

/**
 * One LLM categorization result, in the order of the submitted payload.
 * `category` is constrained to the Phase 0 enum — the model cannot return
 * free text; an invalid category fails schema validation and rejects the
 * whole response (AI_NoObjectGeneratedError), it is never silently accepted.
 *
 * `confidence` accepts `medium` because gemini-class models emit it despite
 * the prompt's high/low guidance; `mergeLlmResults` treats anything below
 * `high` as low confidence (flagged for review).
 */
export const llmResultSchema = z.object({
  category: z.enum(CATEGORIES as [CategoryType, ...CategoryType[]]),
  tags: z.array(z.string()),
  confidence: z.enum(['high', 'medium', 'low']),
});

export type LlmResult = z.infer<typeof llmResultSchema>;

export interface LlmPayloadRow {
  i: number;
  description: string;
  type: 'debit' | 'credit';
  /** Size is a strong clue (₹30 to a person is a snack or an auto, ₹8,000 is
   * rent or a transfer) and identifies no one, so it goes along. */
  amount: number;
}

/**
 * Build the sanitized batch payload for exactly the transactions that still
 * need categorization (`category === null`), preserving their relative order
 * so results can be zipped back by position. Rule-matched transactions never
 * appear here — the LLM must not re-categorize them.
 */
export function buildLlmPayload(
  transactions: readonly MatchedTransaction[],
): LlmPayloadRow[] {
  return transactions
    .filter((txn) => txn.category === null)
    .map((txn, i) => ({
      i,
      description: sanitizeForLlm(txn) || '(no description available)',
      type: txn.type,
      amount: txn.amount,
    }));
}

function hasPhoneHandle(txn: MatchedTransaction | { particulars: string }): boolean {
  return /\bphone-handle\b/i.test(txn.particulars);
}

function hasQrHandle(txn: MatchedTransaction | { particulars: string }): boolean {
  return /\bqr-handle\b/i.test(txn.particulars);
}

function isRoundAmount(amount: number): boolean {
  return amount >= 50 && amount % 50 === 0;
}

function peerEvidenceOk(
  txn: MatchedTransaction,
  all: readonly MatchedTransaction[],
): boolean {
  if (hasQrHandle(txn)) return false;
  // credit from person-style payee: treat credits with phone-handle as person-style evidence
  if (txn.type === 'credit' && hasPhoneHandle(txn)) return true;
  if (txn.type === 'credit' && txn.counterparty) {
    // person-style heuristic: no obvious merchant words? not perfect; allow if phone-handle not present but counterparty exists and has two-way flow
  }
  // two-way flow with same counterparty/matchKey in statement
  const key = txn.counterparty && txn.counterparty.length > 0 ? `cp:${txn.counterparty}` : `mk:${txn.matchKey}`;
  let hasOtherDir = false;
  for (const t of all) {
    if (t === txn) continue;
    const k = t.counterparty && t.counterparty.length > 0 ? `cp:${t.counterparty}` : `mk:${t.matchKey}`;
    if (k !== key) continue;
    if (t.type !== txn.type) {
      hasOtherDir = true;
      break;
    }
  }
  if (hasOtherDir) return true;
  // phone-handle AND round amount (phone-handle alone not enough)
  if (hasPhoneHandle(txn) && isRoundAmount(txn.amount)) return true;
  return false;
}

/**
 * Merge LLM results back into the transaction list.
 *
 * Tiers:
 * - high → applied (category set, not flagged) unless Peer Transfers fails evidence -> Unknown
 * - medium → suggested (category kept, flagged for review) unless Peer Transfers fails evidence -> Unknown
 * - low → unknown (category set to Unknown, flagged)
 *
 * Rule-matched rows are returned untouched. A length mismatch throws.
 * Peer Transfers from LLM require evidence; otherwise downgraded to Unknown.
 */
export function mergeLlmResults(
  transactions: readonly MatchedTransaction[],
  results: readonly LlmResult[],
): MatchedTransaction[] {
  let cursor = 0;
  const merged = transactions.map((txn) => {
    if (txn.category !== null) return { ...txn };
    const result = results[cursor];
    if (result === undefined) {
      throw new Error(
        `LLM results too short: no result for null-category transaction #${cursor}`,
      );
    }
    cursor += 1;
    if (result.confidence === 'low') {
      return {
        ...txn,
        category: 'Unknown',
        tags: result.tags,
        isClarificationNeeded: true,
      } as MatchedTransaction;
    }
    let cat = result.category;
    if (cat === 'Peer Transfers' && !peerEvidenceOk(txn, transactions)) {
      cat = 'Unknown';
    }
    return {
      ...txn,
      category: cat,
      tags: result.tags,
      isClarificationNeeded: result.confidence === 'medium',
    } as MatchedTransaction;
  });
  if (cursor !== results.length) {
    throw new Error(
      `LLM results length mismatch: ${results.length - cursor} unused result(s)`,
    );
  }
  return merged;
}

/**
 * Default few-shot set used only when a user has no confirmed rules yet.
 */
export const DEFAULT_FEW_SHOT_EXAMPLES = [
  'GROWW -> Trading & Investments',
  'Blinkit -> Food & Grocery',
  'Flipkart -> General Shopping & Electronics',
  'IRCTC -> Travel & Trips',
  'SWIGGY -> Food & Grocery',
];

export interface FewShotRule {
  vendorPattern: string;
  category: CategoryType;
  confidence?: number;
  alternates?: readonly string[];
  direction?: 'any' | 'debit' | 'credit';
  mode?: 'categorize' | 'ask';
}

const MAX_FEW_SHOT_RULES = 8;

/**
 * Build dynamic few-shot examples from the user's confirmed, non-conflicting
 * rules so the model adapts to their personal merchants over time. Only
 * pre-normalized patterns + enum categories are included (never raw notes).
 */
export function buildFewShotExamples(rules?: readonly FewShotRule[]): string {
  if (!rules || rules.length === 0) {
    return DEFAULT_FEW_SHOT_EXAMPLES.join('\n');
  }
  const eligible = rules
    .filter(
      (r) =>
        r.vendorPattern.trim().length >= 3 &&
        r.category !== 'Unknown' &&
        r.mode !== 'ask' &&
        (r.confidence ?? 1) >= 0.9 &&
        (!r.alternates || r.alternates.every((a) => a === r.category)),
    )
    .slice(0, MAX_FEW_SHOT_RULES);

  if (eligible.length === 0) {
    return DEFAULT_FEW_SHOT_EXAMPLES.join('\n');
  }
  return eligible
    .map((r) => {
      const dir =
        r.direction && r.direction !== 'any' ? ` (${r.direction})` : '';
      return `${r.vendorPattern.toUpperCase()}${dir} -> ${r.category}`;
    })
    .join('\n');
}

export function buildPrompt(
  payload: readonly LlmPayloadRow[],
  rules?: readonly FewShotRule[],
): string {
  const list = payload
    .map((row) => `${row.i}. [${row.type} ₹${row.amount.toFixed(2)}] ${row.description}`)
    .join('\n');
  const examples = buildFewShotExamples(rules);
  const exampleHeading =
    rules && rules.some((r) => r.vendorPattern.trim().length >= 3 && r.mode !== 'ask' && r.category !== 'Unknown')
      ? 'Example categorizations (from your confirmed rules):'
      : 'Example categorizations:';
  return `Categorize bank transactions into exactly one category from this fixed list:
${CATEGORIES.join(', ')}

Output format: a JSON object {"elements": [...]} containing exactly ${payload.length} elements, one per input transaction, in the same order (element i corresponds to transaction i). Each element must be {"category": "<one category from the list>", "tags": ["short", "labels"], "confidence": "high" | "medium" | "low"}.

Use the amount as a clue: a small payment to a person is usually food, transport or a daily purchase; a large one is more likely rent, a transfer or an investment.

Daily Expenses: everyday payments to individuals (an auto, a snack, a street vendor), typically up to a few hundred rupees. Prefer a specific category (Transport, Food & Grocery…) whenever the description tells you one.

When a payment goes to an individual, is larger than an everyday spend, and you can't tell what it was for, answer "Unknown" with confidence "low". Don't guess.

Confidence: "high" when the description clearly implies the category; "medium" when the merchant is recognizable but the category is only likely; "low" when you are guessing — unknown merchant or ambiguous wording.

Tags: 0 to 3 short labels (merchant/channel), no personal data.

${exampleHeading}
${examples}

Transactions:
${list}`;
}

export const LLM_RAW_LOG_PREFIX = '[llm:raw] ';

/**
 * Pure formatter for the raw-response line — emits nothing itself; the
 * caller decides emission (LLM_DEBUG === '1'). Distinct from the error path:
 * `source: 'error'` carries the raw text of a REJECTED, schema-invalid reply.
 */
export function buildRawLogLine(info: {
  source: 'success' | 'error';
  model: string;
  items: number;
  text?: string;
  usage?: unknown;
  response?: unknown;
}): string {
  const payload: Record<string, unknown> = {
    source: info.source,
    model: info.model,
    items: info.items,
  };
  if (info.text !== undefined) payload.text = info.text;
  if (info.usage !== undefined) payload.usage = info.usage;
  if (info.response !== undefined) payload.response = info.response;
  return `${LLM_RAW_LOG_PREFIX}${JSON.stringify(payload)}`;
}

/**
 * Categorize all null-category transactions of one upload in a SINGLE
 * schema-validated LLM call via the provider fallback chain (see
 * llm-provider.ts — Cerebras → Groq → OpenRouter, configurable), then merge
 * the results back. Rule-matched transactions pass through untouched.
 *
 * Note: the spec asked for `generateObject`; in the installed ai@7 that API
 * is deprecated in favor of `generateText` + `Output.array({ element })`,
 * which provides the same Zod-validated structured output (invalid output
 * throws AI_NoObjectGeneratedError instead of being accepted).
 *
 * Throws if the key is missing, the model returns a schema-invalid /
 * wrong-length result, or the API call fails — callers should fail the
 * upload rather than persist partially categorized data.
 */
export async function categorizeTransactions(
  transactions: readonly MatchedTransaction[],
  rules?: readonly FewShotRule[],
): Promise<MatchedTransaction[]> {
  const payload = buildLlmPayload(transactions);
  if (payload.length === 0) {
    return transactions.map((txn) => ({ ...txn }));
  }
  if (!hasLlmProviders()) {
    throw new Error('LLM API key is not set');
  }
  const debug = process.env.LLM_DEBUG === '1';
  let merged: MatchedTransaction[];
  let servedBy: string | undefined;
  try {
    const result = await withLlmFallback(
      'categorize',
      async (model, provider) => {
        servedBy = provider.model;
        return generateText({
          model,
          output: Output.array({
            element: llmResultSchema,
            minItems: payload.length,
            maxItems: payload.length,
          }),
          prompt: buildPrompt(payload, rules),
          // Per-provider retries as in the chat route — exhausted retries fall
          // through withLlmFallback to the next provider (see llm-provider.ts).
          maxRetries: provider.retries,
        });
      },
    );
    if (debug) {
      console.log(
        buildRawLogLine({
          source: 'success',
          model: servedBy ?? 'unknown',
          items: payload.length,
          text: result.text,
          usage: result.usage,
          response: result.response,
        }),
      );
    }
    merged = mergeLlmResults(transactions, result.output);
  } catch (err) {
    if (debug && err instanceof NoObjectGeneratedError) {
      console.log(
        buildRawLogLine({
          source: 'error',
          model: servedBy ?? 'unknown',
          items: payload.length,
          text: err.text,
          usage: err.usage,
          response: err.response,
        }),
      );
    }
    throw err;
  }
  return merged;
}

/** Unmarked: the categoriser gave no category (a low-confidence guess lands as Unknown). */
const DAILY_ELIGIBLE = new Set<CategoryType | null>([null, 'Unknown']);

/**
 * Small UPI payments nothing could place (a ₹25 auto, a ₹40 snack, each to a
 * different person) go to Daily Expenses instead of piling up unclassified.
 * Only unmarked rows: anything a rule or the categoriser placed keeps its category.
 *
 * `beforeLlm` is the rule-matching output (category null = no rule matched);
 * `after` is the same rows once categorised, in the same order.
 */
export function fillDailyExpenses(
  beforeLlm: readonly MatchedTransaction[],
  after: readonly MatchedTransaction[],
): MatchedTransaction[] {
  return after.map((txn, i) => {
    const ruled = beforeLlm[i]?.category !== null;
    if (ruled || !isSmallUpiDebit(txn)) return txn;
    if (!DAILY_ELIGIBLE.has(txn.category)) return txn;
    return { ...txn, category: 'Daily Expenses', isClarificationNeeded: false };
  });
}
