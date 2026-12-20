import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { matchRules } from '../src/lib/match-rules';
import { categorizeTransactions, buildPrompt, type LlmPayloadRow } from '../src/lib/llm-categorize';
import { normalizeMatchKey } from '../src/lib/parse-statement';
import type { ParsedTransaction } from '../src/lib/parse-statement';
import { CATEGORIES, type CategoryType } from '../src/lib/categories';
import { hasLlmProviders } from '../src/lib/llm-provider';

const __dirname = dirname(fileURLToPath(import.meta.url));

type GtRow = {
  particulars: string;
  amount: number;
  type: 'debit' | 'credit';
  date?: string;
  category: CategoryType;
  holdout?: boolean;
  knowableFromText?: boolean;
};

function toParsed(row: GtRow): ParsedTransaction {
  const text = row.particulars.trim().replace(/\s+/g, ' ');
  return {
    date: row.date ?? '2026-01-01',
    particulars: text,
    matchKey: normalizeMatchKey(text),
    counterparty: null,
    amount: row.amount,
    type: row.type,
    category: 'Other',
    tags: [],
    isClarificationNeeded: false,
    userNotes: null,
  };
}

const KNOWABLE_NOT: RegExp[] = [
  /kanishka/i,
  /gullakt/i,
  /gulakt/i,
  /trip cluster/i,
];

function isKnowableDefault(particulars: string): boolean {
  if (KNOWABLE_NOT.some((re) => re.test(particulars))) return false;
  // Generic merchants/names we treat as knowable in this fixture
  return true;
}

type EvalPred = { category: CategoryType | null; confidence: 'high' | 'medium' | 'low' | 'none' };

function buildConfusion(
  preds: Array<{ category: CategoryType | null | 'null'; confidence?: Conf }>,
  truth: GtRow[],
  labels: string[],
): number[][] {
  const idx = new Map<string, number>();
  labels.forEach((l, i) => idx.set(l, i));
  const m = Array.from({ length: labels.length }, () => Array(labels.length).fill(0));
  for (let i = 0; i < truth.length; i++) {
    const exp = truth[i].category;
    const predRaw = preds[i]?.category ?? 'null';
    const pred = predRaw === null ? 'null' : String(predRaw);
    const r = idx.get(exp);
    const c = idx.get(pred);
    if (r !== undefined && c !== undefined) m[r][c] += 1;
  }
  return m;
}

function printMatrix(matrix: number[][], labels: string[]) {
  const colW = Math.max(8, ...labels.map((l) => l.length)) + 1;
  process.stdout.write(''.padStart(colW));
  for (const l of labels) process.stdout.write(l.slice(0, colW - 1).padStart(colW));
  process.stdout.write('\n');
  for (let r = 0; r < labels.length; r++) {
    process.stdout.write(labels[r].slice(0, colW - 1).padStart(colW));
    for (let c = 0; c < labels.length; c++) {
      process.stdout.write(String(matrix[r][c]).padStart(colW));
    }
    process.stdout.write('\n');
  }
}

async function runOnce(raw: GtRow[]) {
  const parsed = raw.map(toParsed);
  const afterRules = matchRules(parsed, []);
  const full = await categorizeTransactions(afterRules);
  const preds: EvalPred[] = full.map((t, i) => {
    // We don't have confidence from merge in output; recompute by checking: if came from rule match in our flow,
    // rules set category without low-merge except we don't store conf. But for this report we infer:
    // Easier: track via re-running logic is messy; instead, inspect: low confidence LLM gave Unknown -> 'low' in effect.
    // For simplicity, approximate: if category is Unknown and it was null before LLM, we call it abstained/low path.
    // But we need actual confidence. So we re-run categorize path differently.
    void i;
    return { category: t.category, confidence: 'none' as const };
  });
  return { full, preds };
}

async function main() {
  const gtPath = join(__dirname, '..', 'tests', 'fixtures', 'ground-truth.json');
  if (!existsSync(gtPath)) {
    console.error(`Missing ${gtPath}`);
    process.exit(2);
  }
  const rawAll = JSON.parse(readFileSync(gtPath, 'utf8')) as GtRow[];
  const raw = rawAll.filter((r) => !r.holdout);
  const holdout = rawAll.filter((r) => r.holdout);

  console.log('Holdout rows (excluded from scoring):', holdout.map((h) => h.particulars));

  if (!hasLlmProviders()) {
    console.log('SKIPPED: no LLM API key/provider env vars set.');
    return;
  }

  const runs = 3;
  const results: Array<{
    correct: number;
    wrongApplied: number;
    abstained: number;
    conf: { high: number; medium: number; low: number };
    knowableAcc: { correct: number; total: number };
  }> = [];

  for (let run = 0; run < runs; run++) {
    console.log(`\n--- Run ${run + 1}/${runs} ---`);
    const parsed = raw.map(toParsed);
    const afterRules = matchRules(parsed, []);
    const { merged, confCounts } = await categorizeWithConf(afterRules);
    let correct = 0;
    let wrongApplied = 0;
    let abstained = 0;
    for (let i = 0; i < raw.length; i++) {
      const exp = raw[i].category;
      const pred = merged[i].category;
      const conf = merged[i].confidence;
      const isAbstained = pred === 'Unknown' || conf === 'low' || conf === 'none-rule-unknown';
      if (pred === exp) {
        correct++;
      } else if (!isAbstained && (conf === 'high' || conf === 'medium')) {
        wrongApplied++;
      } else {
        abstained++;
      }
    }
    let kCorrect = 0;
    let kTotal = 0;
    for (let i = 0; i < raw.length; i++) {
      const knowable = raw[i].knowableFromText ?? isKnowableDefault(raw[i].particulars);
      if (!knowable) continue;
      kTotal++;
      if (merged[i].category === raw[i].category) kCorrect++;
    }
    results.push({
      correct,
      wrongApplied,
      abstained,
      conf: confCounts,
      knowableAcc: { correct: kCorrect, total: kTotal },
    });

    console.log(`Outcomes: correct=${correct} wrongApplied(high/med wrong)=${wrongApplied} abstained(Unknown/low)= ${abstained}`);
    console.log(`Confidence counts (from this run): high=${confCounts.high} medium=${confCounts.medium} low=${confCounts.low}`);
    const labels = [...CATEGORIES, 'Unknown', 'null'];
    const matrix = buildConfusion(
      merged.map((m) => ({ category: (m.category ?? 'null') as CategoryType | 'null', confidence: m.confidence })),
      raw,
      labels,
    );
    console.log('Confusion matrix (rows=expected, cols=pred):');
    printMatrix(matrix, labels);
    console.log(`Knowable subset (flag): ${kCorrect}/${kTotal} (${kTotal ? ((kCorrect / kTotal) * 100).toFixed(2) : '0'}%)`);
  }

  const mins = {
    correct: Math.min(...results.map((r) => r.correct)),
    wrongApplied: Math.min(...results.map((r) => r.wrongApplied)),
    abstained: Math.min(...results.map((r) => r.abstained)),
  };
  const maxs = {
    correct: Math.max(...results.map((r) => r.correct)),
    wrongApplied: Math.max(...results.map((r) => r.wrongApplied)),
    abstained: Math.max(...results.map((r) => r.abstained)),
  };
  const means = {
    correct: results.reduce((a, r) => a + r.correct, 0) / results.length,
    wrongApplied: results.reduce((a, r) => a + r.wrongApplied, 0) / results.length,
    abstained: results.reduce((a, r) => a + r.abstained, 0) / results.length,
  };
  console.log('\n=== 3-run summary ===');
  console.log('min/max/mean:', {
    correct: { min: mins.correct, max: maxs.correct, mean: means.correct.toFixed(2) },
    wrongApplied: { min: mins.wrongApplied, max: maxs.wrongApplied, mean: means.wrongApplied.toFixed(2) },
    abstained: { min: mins.abstained, max: maxs.abstained, mean: means.abstained.toFixed(2) },
  });
}

type Conf = 'high' | 'medium' | 'low' | 'none-rule-unknown';
type MergedItem = { category: CategoryType | null; confidence: Conf };

async function categorizeWithConf(
  afterRules: ReturnType<typeof matchRules>,
): Promise<{ merged: MergedItem[]; confCounts: { high: number; medium: number; low: number } }> {
  const { hasLlmProviders: has } = await import('../src/lib/llm-provider');
  if (!has()) throw new Error('no llm');
  const payloadMod = await import('../src/lib/llm-categorize');
  const payload = payloadMod.buildLlmPayload(afterRules);
  const merged: MergedItem[] = afterRules.map((t) => {
    if (t.category !== null) return { category: t.category, confidence: 'high' };
    return { category: null, confidence: 'none-rule-unknown' };
  });
  const confCounts = { high: 0, medium: 0, low: 0 };
  for (const m of merged) {
    if (m.confidence === 'high') confCounts.high++;
  }
  if (payload.length === 0) {
    return { merged, confCounts };
  }
  const { withLlmFallback } = await import('../src/lib/llm-provider');
  const { generateText, Output } = await import('ai');
  const { llmResultSchema, buildPrompt } = payloadMod;
  const result = await withLlmFallback('categorize-report', async (model, provider) => {
    return generateText({
      model,
      output: Output.array({
        element: llmResultSchema,
        minItems: payload.length,
        maxItems: payload.length,
      }),
      prompt: buildPrompt(payload),
      maxRetries: provider.retries,
    });
  });
  let cursor = 0;
  for (let i = 0; i < afterRules.length; i++) {
    if (afterRules[i].category !== null) continue;
    const r = result.output[cursor++];
    if (!r) break;
    if (r.confidence === 'low') {
      merged[i] = { category: 'Unknown', confidence: 'low' };
      confCounts.low++;
    } else if (r.confidence === 'medium') {
      // apply peer evidence same as merge logic
      const txn = afterRules[i];
      let cat: CategoryType = r.category;
      if (cat === 'Peer Transfers' && !peerEvidenceOkForReport(txn)) {
        cat = 'Unknown';
      }
      merged[i] = { category: cat, confidence: 'medium' };
      if (cat === 'Unknown') confCounts.low++; // counted as abstained in our scheme? but we set confidence medium in origin; be careful
      else confCounts.medium++;
    } else {
      const txn = afterRules[i];
      let cat: CategoryType = r.category;
      if (cat === 'Peer Transfers' && !peerEvidenceOkForReport(txn)) {
        cat = 'Unknown';
        confCounts.low++;
      } else {
        confCounts.high++;
      }
      merged[i] = { category: cat, confidence: cat === 'Unknown' && r.confidence === 'high' ? 'low' : 'high' };
    }
  }
  return { merged, confCounts };
}

function peerEvidenceOkForReport(txn: ReturnType<typeof matchRules>[number]): boolean {
  const particulars = txn.particulars ?? '';
  const hasPhone = /\bphone-handle\b/i.test(particulars);
  const hasQr = /\bqr-handle\b/i.test(particulars);
  if (hasQr) return false;
  if (txn.type === 'credit' && hasPhone) return true;
  if (hasPhone && txn.amount >= 50 && txn.amount % 50 === 0) return true;
  return false;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});