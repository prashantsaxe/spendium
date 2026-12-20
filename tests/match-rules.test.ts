import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import {
  matchRules,
  type MatchRule,
} from '../src/lib/match-rules';
import { normalizeMatchKey } from '../src/lib/parse-statement';
import type { ParsedTransaction } from '../src/lib/parse-statement';
import { HAS_UNION_FIXTURE, parseUnionFixture } from './helpers/union-fixture';

// --- fixtures ----------------------------------------------------------------

const parsed = HAS_UNION_FIXTURE ? parseUnionFixture() : null;

interface SeedRow {
  id: string;
  date: string;
  particulars: string;
  amount: number;
  type: 'debit' | 'credit';
  category: string;
  tags: string[];
}

const seedRows: SeedRow[] = JSON.parse(
  readFileSync(
    fileURLToPath(new URL('../seed-transactions.json', import.meta.url)),
    'utf8',
  ),
);

function toParsed(row: SeedRow): ParsedTransaction {
  return {
    date: row.date,
    particulars: row.particulars,
    matchKey: normalizeMatchKey(row.particulars),
    counterparty: null,
    amount: row.amount,
    type: row.type as 'debit' | 'credit',
    category: 'Other',
    tags: row.tags,
    isClarificationNeeded: false,
    userNotes: null,
  };
}

function txn(overrides: Partial<ParsedTransaction> = {}): ParsedTransaction {
  return {
    date: '2026-09-01',
    particulars: 'SAMPLE',
    matchKey: normalizeMatchKey('SAMPLE'),
    counterparty: null,
    amount: 100,
    type: 'debit',
    category: 'Other',
    tags: [],
    isClarificationNeeded: false,
    userNotes: null,
    ...overrides,
  };
}

let ruleSeq = 0;

function makeRule(
  partial: Partial<MatchRule> & { vendorPattern: string },
): MatchRule {
  ruleSeq += 1;
  return {
    id: `r-${ruleSeq}`,
    category: 'Other',
    confidence: 1,
    alternates: [],
    ...partial,
  };
}
