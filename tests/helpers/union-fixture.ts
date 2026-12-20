import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { PdfDocumentText } from '../../src/lib/pdf-text';
import { parseStatement, type ParseResult } from '../../src/lib/parse-statement';

const UNION_FIXTURE_PATH = fileURLToPath(
  new URL('../fixtures/union-bank-75.layout.json', import.meta.url),
);

/** True when the gitignored local Union Bank layout fixture is present. */
export const HAS_UNION_FIXTURE = existsSync(UNION_FIXTURE_PATH);

export const UNION_FIXTURE_SKIP = HAS_UNION_FIXTURE
  ? false
  : 'gitignored local fixture tests/fixtures/union-bank-75.layout.json is absent';

/** The 75-entry Union Bank statement, laid out with positions (see scripts/make-layout-fixture.ts). */
export function unionLayout(): PdfDocumentText {
  return JSON.parse(readFileSync(UNION_FIXTURE_PATH, 'utf8')) as PdfDocumentText;
}

export function parseUnionFixture(): ParseResult {
  return parseStatement(unionLayout());
}
