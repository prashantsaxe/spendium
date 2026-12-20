import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { PdfDocumentText } from '../../src/lib/pdf-text';
import { parseStatement, type ParseResult } from '../../src/lib/parse-statement';

/** The 75-entry Union Bank statement, laid out with positions (see scripts/make-layout-fixture.ts). */
export function unionLayout(): PdfDocumentText {
  return JSON.parse(
    readFileSync(fileURLToPath(new URL('../fixtures/union-bank-75.layout.json', import.meta.url)), 'utf8'),
  ) as PdfDocumentText;
}

export function parseUnionFixture(): ParseResult {
  return parseStatement(unionLayout());
}
