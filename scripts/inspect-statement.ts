/**
 * Privacy-safe layout dump of a statement PDF, for debugging the parser on a
 * file nobody else should see. Prints the header the parser found and the
 * SHAPE of the first table lines: digits become 9, letters A/a, punctuation
 * and spacing stay ("05-Sep-2026" -> "99-Aaa-9999"). Nothing above the
 * header is printed at all.
 *
 *   node --import tsx scripts/inspect-statement.ts path/to/statement.pdf
 */
import { readFileSync } from 'node:fs';
import { extractText } from '../src/lib/pdf-extract';
import { parseStatement } from '../src/lib/parse-statement';
import { columnOf, findHeader } from '../src/lib/statement-layout';

const shape = (s: string) =>
  s
    .replace(/[0-9]/g, '9')
    .replace(/[A-Z]/g, 'A')
    .replace(/[a-z]/g, 'a')
    .replace(/[^\x20-\x7e]/g, '?')
    .slice(0, 40);

async function main() {
  const file = process.argv[2];
  if (!file) {
    console.error('usage: node --import tsx scripts/inspect-statement.ts <statement.pdf>');
    process.exit(2);
  }
  const doc = await extractText(new Uint8Array(readFileSync(file)));
  console.log(`pages=${doc.totalPages} linesPerPage=[${doc.pages.map((p) => p.lines.length).join(', ')}]`);

  const p = doc.pages.findIndex((page) => findHeader(page));
  if (p < 0) {
    console.log('NO HEADER FOUND');
    return;
  }
  const page = doc.pages[p];
  const header = findHeader(page)!;
  console.log(`\nheader on page ${p + 1}, lines ${header.firstLine}-${header.lastLine}:`);
  header.columns.forEach((c, i) =>
    console.log(`  [${i}] ${c.role.padEnd(9)} x ${c.x0.toFixed(1)}-${c.x1.toFixed(1)}  "${c.label}"`),
  );

  console.log('\nfirst 25 lines after the header (shape only): top | [column] x0-x1 shape');
  for (const line of page.lines.slice(header.lastLine + 1, header.lastLine + 26)) {
    const parts = line.items.map((it) => {
      const col = columnOf(it, header.columns);
      return `[${col < 0 ? 'out' : col}] ${it.x.toFixed(0)}-${(it.x + it.width).toFixed(0)} "${shape(it.str)}"`;
    });
    console.log(`${line.top.toFixed(1).padStart(6)} | ${parts.join('  ')}`);
  }

  try {
    const r = parseStatement(doc);
    const d = r.diagnostics;
    console.log(
      `\nparse: rows=${r.rows.length} verified=${r.verified} wrap=${d.wrapMode}/${d.wrapModeFrom} ` +
        `order=${d.order} opening=${d.openingBalanceFrom} cutAbove=${d.linesAboveHeader} ` +
        `skipped=${d.skippedLines} unbalanced=${d.unbalancedRows.length} rowIssues=${d.rowIssues.length}`,
    );
  } catch (error) {
    console.log(`\nparse threw: ${error instanceof Error ? `${error.name}: ${error.message}` : String(error)}`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
