/**
 * Rebuilds tests/fixtures/union-bank-75.layout.json from union-bank-75.txt.
 *
 * The text fixture is the old flattened extraction (one string per line, the
 * page-1 header already cut). The parser now reads positioned text, so this
 * lays each line back out in Union Bank's columns: words go to their column's
 * x, amounts are right-aligned in Withdrawal or Deposit, lines are 10pt apart.
 * A fake name/address/account block is added above the table header so tests
 * can prove the privacy cut removes it.
 *
 *   node --import tsx scripts/make-layout-fixture.ts
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { PdfDocumentText, PdfLine, PdfPage, PdfTextItem } from '../src/lib/pdf-text';

const SRC = fileURLToPath(new URL('../tests/fixtures/union-bank-75.txt', import.meta.url));
const OUT = fileURLToPath(new URL('../tests/fixtures/union-bank-75.layout.json', import.meta.url));

const CHAR_W = 4.4;
const H = 8;
const LINE = 10;

const COL = {
  si: 30,
  date: 48,
  particulars: 100,
  chq: 262,
  withdrawalRight: 370,
  depositRight: 450,
  balanceRight: 545,
};

const item = (str: string, x: number): PdfTextItem => ({ str, x, width: str.length * CHAR_W, height: H });
const right = (str: string, rightEdge: number) => item(str, rightEdge - str.length * CHAR_W);

const HEADER: PdfTextItem[] = [
  item('SI', COL.si),
  item('Date', COL.date),
  item('Particulars', COL.particulars),
  item('Chq Num', COL.chq),
  right('Withdrawal', COL.withdrawalRight),
  right('Deposit', COL.depositRight),
  right('Balance', COL.balanceRight),
];

const FAKE_PII = [
  'UNION BANK OF INDIA',
  'Customer Name : RAHUL TESTNAME',
  'Address : 12 FAKE STREET, GOMTI NAGAR, LUCKNOW 226010',
  'Account Number : 520101234567890',
  'IFSC : UBIN0812345 Customer ID : 998877665',
  'Email : rahul.testname@example.com',
];

const OPENING_RE = /^(\d+)\s+Opening Balance\s+([\d,]+\.\d{2})(?:\s+(Cr|Dr))?$/;
const ANCHOR_RE =
  /^(\d{1,4})\s+(\d{2}-\d{2}-\d{4})\s+(?:(.*?)\s+)?(\d[\d,]*\.\d{2})\s+(\d[\d,]*\.\d{2})(?:\s+(Cr|Dr))?$/;
const num = (s: string) => Number(s.replace(/,/g, ''));

const raw = readFileSync(SRC, 'utf8').split(/\r?\n/);
const pages: PdfPage[] = [];
let lines: PdfLine[] = [];
let top = 60;
let prevBalance = 0;
let inFooter = false;

const push = (items: PdfTextItem[]) => {
  lines.push({ top, items });
  top += LINE;
};
const endPage = () => {
  pages.push({ width: 595, height: 842, lines });
  lines = [];
  top = 60;
};

for (const p of FAKE_PII) push([item(p, 30)]);
top += LINE;

for (const rawLine of raw) {
  const line = rawLine.trim();
  if (!line) continue;
  if (line === 'SI Date Particulars Chq Num Withdrawal Deposit Balance') {
    push(HEADER);
    continue;
  }
  if (/^\d+ of \d+$/.test(line)) {
    top = 800;
    push([item(line, 280)]);
    endPage();
    continue;
  }
  if (/^Total Debits\b/.test(line)) inFooter = true;

  const opening = line.match(OPENING_RE);
  if (opening && !inFooter) {
    prevBalance = num(opening[2]);
    push([
      item(opening[1], COL.si),
      item('Opening Balance', COL.particulars),
      right(`${opening[2]} ${opening[3] ?? ''}`.trim(), COL.balanceRight),
    ]);
    continue;
  }
  const anchor = line.match(ANCHOR_RE);
  if (anchor && !inFooter) {
    const [, si, date, inline, amount, balance, crdr] = anchor;
    const isCredit = num(balance) > prevBalance;
    prevBalance = num(balance);
    const items = [item(si, COL.si), item(date, COL.date)];
    if (inline) items.push(item(inline, COL.particulars));
    items.push(right(amount, isCredit ? COL.depositRight : COL.withdrawalRight));
    items.push(right(`${balance} ${crdr ?? ''}`.trim(), COL.balanceRight));
    push(items);
    continue;
  }
  // Narration lines sit in the Particulars column; the preamble and footer
  // run from the left margin.
  const isPreamble = pages.length === 0 && !lines.some((l) => l.items === HEADER);
  push([item(line, inFooter || isPreamble ? 30 : COL.particulars)]);
}
if (lines.length) endPage();

const doc: PdfDocumentText = {
  pages,
  totalPages: pages.length,
  pageCharCounts: pages.map((p) =>
    p.lines.reduce((n, l) => n + l.items.reduce((m, i) => m + i.str.replace(/\s+/g, '').length, 0), 0),
  ),
};
writeFileSync(OUT, `${JSON.stringify(doc)}\n`);
console.log(`wrote ${OUT}: ${pages.length} pages, ${pages.reduce((n, p) => n + p.lines.length, 0)} lines`);
