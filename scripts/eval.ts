import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { CategoryType } from '../src/lib/categories';
import {
  buildLlmPayload,
  buildPrompt,
  categorizeTransactions,
  fillDailyExpenses,
  mergeLlmResults,
  type LlmResult,
} from '../src/lib/llm-categorize';
import { estimateCostUsd } from '../src/lib/llm-telemetry';
import { hasLlmProviders } from '../src/lib/llm-provider';
import { matchRules, type MatchRule } from '../src/lib/match-rules';
import { normalizeMatchKey, type ParsedTransaction } from '../src/lib/parse-statement';

const __dirname = dirname(fileURLToPath(import.meta.url));
const FIXTURE_PATH = join(__dirname, '..', 'tests', 'fixtures', 'eval-statements.json');
const BENCH_MODEL = 'gemini-3.5-flash-lite';
const CHARS_PER_TOKEN = 4;
const EST_OUTPUT_TOKENS_PER_ROW = 22;

interface EvalRow {
  month: number;
  date: string;
  particulars: string;
  amount: number;
  type: 'debit' | 'credit';
  category: CategoryType;
  expectedVendor: string;
  peerTrap?: boolean;
}

function toParsed(row: EvalRow): ParsedTransaction {
  return {
    date: row.date,
    particulars: row.particulars,
    matchKey: normalizeMatchKey(row.particulars),
    counterparty: null,
    amount: row.amount,
    type: row.type,
    category: 'Other',
    tags: [],
    isClarificationNeeded: false,
    userNotes: null,
  };
}

function estimateTokens(promptChars: number, rowsSent: number): {
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
} {
  if (rowsSent === 0) return { inputTokens: 0, outputTokens: 0, costUsd: 0 };
  const inputTokens = Math.ceil(promptChars / CHARS_PER_TOKEN);
  const outputTokens = rowsSent * EST_OUTPUT_TOKENS_PER_ROW;
  const costUsd = estimateCostUsd(BENCH_MODEL, inputTokens, outputTokens) ?? 0;
  return { inputTokens, outputTokens, costUsd };
}

function learnRulesFromMonth(rows: readonly EvalRow[]): MatchRule[] {
  const seen = new Set<string>();
  const learned: MatchRule[] = [];
  for (const row of rows) {
    if (row.category === 'Unknown' || row.category === 'Daily Expenses' || row.category === 'Peer Transfers') {
      continue;
    }
    const pattern = normalizeMatchKey(row.expectedVendor);
    const key = `${pattern}|${row.type}`;
    if (pattern.length < 3 || seen.has(key)) continue;
    seen.add(key);
    learned.push({
      id: `rule-${learned.length + 1}`,
      vendorPattern: pattern,
      category: row.category,
      confidence: 1,
      alternates: [],
      direction: row.type,
      mode: 'categorize',
    });
  }
  return learned;
}

function pct(num: number, den: number): string {
  if (den === 0) return '0.0%';
  return `${((num / den) * 100).toFixed(1)}%`;
}

function evaluatePeerTransferGuard(rows: readonly EvalRow[]): {
  trapsTotal: number;
  withoutGuardFp: number;
  withGuardFp: number;
} {
  const traps = rows.filter((r) => r.peerTrap);
  const parsed = rows.map(toParsed);
  const unmatched = matchRules(parsed, []);
  // Simulate an over-eager model predicting Peer Transfers on every trap row.
  const simulatedResults: LlmResult[] = rows.map((r) => ({
    category: r.peerTrap ? 'Peer Transfers' : r.category,
    tags: [],
    confidence: 'high',
  }));
  const merged = mergeLlmResults(unmatched, simulatedResults);

  let withGuardFp = 0;
  for (let i = 0; i < rows.length; i += 1) {
    if (rows[i]!.peerTrap && merged[i]!.category === 'Peer Transfers') {
      withGuardFp += 1;
    }
  }
  return {
    trapsTotal: traps.length,
    withoutGuardFp: traps.length,
    withGuardFp,
  };
}

function printRulesFirstSavings(allRows: readonly EvalRow[]) {
  const months = [1, 2, 3];
  const cumulativeRules: MatchRule[] = [];
  let baselineInputTokens = 0;
  let totalInputTokens = 0;
  let totalRows = 0;
  let totalRuleHits = 0;

  console.log('\n### Rules-First Token & Cost Reduction (3-Month Simulation)\n');
  console.log('| Month | Total Rows | Rule Hits | Sent to LLM | Hit Rate | Est. Input Tokens (No Rules) | Est. Input Tokens (With Rules) | Token Savings | Est. Cost (USD) |');
  console.log('| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |');

  for (const month of months) {
    const monthRows = allRows.filter((r) => r.month === month);
    const parsed = monthRows.map(toParsed);

    // Baseline: 0 rules
    const noRulesPayload = buildLlmPayload(matchRules(parsed, []));
    const noRulesEst = estimateTokens(buildPrompt(noRulesPayload).length, noRulesPayload.length);

    // With rules accumulated from prior months
    const afterRules = matchRules(parsed, cumulativeRules);
    const withRulesPayload = buildLlmPayload(afterRules);
    const withRulesEst = estimateTokens(
      buildPrompt(withRulesPayload, cumulativeRules).length,
      withRulesPayload.length,
    );

    const ruleHits = monthRows.length - withRulesPayload.length;
    const savedTokens = Math.max(0, noRulesEst.inputTokens - withRulesEst.inputTokens);

    baselineInputTokens += noRulesEst.inputTokens;
    totalInputTokens += withRulesEst.inputTokens;
    totalRows += monthRows.length;
    totalRuleHits += ruleHits;

    console.log(
      `| Month ${month} | ${monthRows.length} | ${ruleHits} | ${withRulesPayload.length} | ${pct(ruleHits, monthRows.length)} | ${noRulesEst.inputTokens} | ${withRulesEst.inputTokens} | ${pct(savedTokens, noRulesEst.inputTokens)} | $${withRulesEst.costUsd.toFixed(6)} |`,
    );

    // Learn confirmed rules from this month's corrections for next month
    cumulativeRules.push(...learnRulesFromMonth(monthRows));
  }

  const totalSaved = Math.max(0, baselineInputTokens - totalInputTokens);
  console.log(
    `| **Total** | **${totalRows}** | **${totalRuleHits}** | **${totalRows - totalRuleHits}** | **${pct(totalRuleHits, totalRows)}** | **${baselineInputTokens}** | **${totalInputTokens}** | **${pct(totalSaved, baselineInputTokens)}** | — |`,
  );
}

async function runLiveCategorization(allRows: readonly EvalRow[]) {
  console.log('\n### Live LLM Categorization Accuracy\n');
  const parsed = allRows.map(toParsed);
  const afterRules = matchRules(parsed, []);
  const startedAt = Date.now();
  const categorized = fillDailyExpenses(afterRules, await categorizeTransactions(afterRules));
  const durationMs = Date.now() - startedAt;

  let correct = 0;
  let abstained = 0;
  let wrongApplied = 0;
  let peerFalsePositives = 0;
  let peerPredicted = 0;

  for (let i = 0; i < allRows.length; i += 1) {
    const exp = allRows[i]!.category;
    const pred = categorized[i]!.category;
    if (pred === 'Peer Transfers') {
      peerPredicted += 1;
      if (exp !== 'Peer Transfers') peerFalsePositives += 1;
    }
    if (pred === exp) correct += 1;
    else if (pred === 'Unknown') abstained += 1;
    else wrongApplied += 1;
  }

  console.log(`- Rows evaluated: ${allRows.length} (${durationMs}ms)`);
  console.log(`- Overall accuracy: ${correct}/${allRows.length} (${pct(correct, allRows.length)})`);
  console.log(`- Abstained to Unknown: ${abstained} (${pct(abstained, allRows.length)})`);
  console.log(`- Wrong applied: ${wrongApplied} (${pct(wrongApplied, allRows.length)})`);
  console.log(`- Peer Transfers FP rate: ${peerFalsePositives}/${peerPredicted || 1} (${pct(peerFalsePositives, peerPredicted)})`);
}

async function main() {
  const offline = process.argv.includes('--offline');
  const allRows = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8')) as EvalRow[];

  console.log(`# Spendium Evaluation Report (${offline ? 'offline' : hasLlmProviders() ? 'live' : 'offline fallback'})`);
  console.log(`Dataset: ${allRows.length} labeled transactions across 3 months (\`tests/fixtures/eval-statements.json\`)`);

  printRulesFirstSavings(allRows);

  const guard = evaluatePeerTransferGuard(allRows);
  console.log('\n### Peer Transfers Evidence Guard (Adversarial Simulation)\n');
  console.log('| Configuration | Trap Rows | False Positives | FP Rate |');
  console.log('| --- | ---: | ---: | ---: |');
  console.log(`| Without \`peerEvidenceOk\` | ${guard.trapsTotal} | ${guard.withoutGuardFp} | ${pct(guard.withoutGuardFp, guard.trapsTotal)} |`);
  console.log(`| With \`peerEvidenceOk\` | ${guard.trapsTotal} | ${guard.withGuardFp} | ${pct(guard.withGuardFp, guard.trapsTotal)} |`);

  if (!offline && hasLlmProviders()) {
    await runLiveCategorization(allRows);
  } else {
    console.log('\n*(Skipped live LLM accuracy run — pass API keys and omit `--offline` to measure live model accuracy.)*');
  }
}

main().catch((err) => {
  console.error('[eval] failed:', err);
  process.exit(1);
});
