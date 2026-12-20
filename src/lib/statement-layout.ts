/**
 * Finds a statement's transaction table by its header row and maps each
 * column's horizontal extent. Works from word meanings ("Withdrawal",
 * "Debit Amount", "Dr" are all the debit column), not from one bank's
 * wording, and copes with headers stacked over two or three lines.
 */
import type { PdfLine, PdfPage, PdfTextItem } from './pdf-text';

export type ColumnRole =
  | 'date'
  | 'valueDate'
  | 'narration'
  | 'reference'
  | 'debit'
  | 'credit'
  | 'amount'
  | 'drcr'
  | 'balance'
  | 'unknown';

export interface Column {
  role: ColumnRole;
  label: string;
  x0: number;
  x1: number;
}

export interface TableHeader {
  /** Index of the header's first and last line within the page. */
  firstLine: number;
  lastLine: number;
  /** Sorted left to right. */
  columns: Column[];
}

/** Headers never sit more than this many lines deep. */
const MAX_HEADER_LINES = 3;

function normalizeLabel(label: string): string {
  return label
    .toLowerCase()
    .replace(/[^a-z]+/g, ' ')
    .trim();
}

/** What a header label means. Order matters: "Value Date" before "Date". */
export function classifyHeaderLabel(label: string): ColumnRole {
  const t = normalizeLabel(label);
  if (!t) return 'unknown';
  const has = (re: RegExp) => re.test(t);

  if (has(/\bvalue\s*(date|dt)\b/)) return 'valueDate';
  const debitWord = has(/\b(withdrawals?|debits?|dr|paid\s*out)\b/);
  const creditWord = has(/\b(deposits?|credits?|cr|paid\s*in)\b/);
  if (debitWord && creditWord) return 'drcr';
  if (has(/\b(balance|bal)\b/)) return 'balance';
  if (debitWord) return 'debit';
  if (creditWord) return 'credit';
  if (has(/\b(chq|cheque|check)\b/)) return 'reference';
  if (has(/\b(date|dt)\b/)) return 'date';
  if (has(/\b(particulars|narration|description|remarks|details|transaction\s*remarks)\b/)) {
    return 'narration';
  }
  if (has(/\b(amount|amt)\b/)) return 'amount';
  if (has(/^type$/)) return 'drcr';
  if (
    has(
      /\b(chq|cheque|check|ref|reference|si|sl|sr|serial|no|num|number|id|utr|instrument|branch|code|mode|init|tran|txn)\b/,
    )
  ) {
    return 'reference';
  }
  return 'unknown';
}

interface Phrase {
  text: string;
  x0: number;
  x1: number;
  line: number;
}

/** Split a line into phrases: words closer than about a space apart. */
function phrasesOf(items: readonly PdfTextItem[], line: number): Phrase[] {
  const phrases: Phrase[] = [];
  for (const item of items) {
    const x0 = item.x;
    const x1 = item.x + item.width;
    const last = phrases[phrases.length - 1];
    // About one space wide: tight enough that neighbouring columns stay apart.
    const joinGap = Math.max(1.5, 0.4 * (item.height || 8));
    if (last && x0 - last.x1 <= joinGap) {
      last.text += x0 - last.x1 > 1 ? ` ${item.str}` : item.str;
      last.x1 = Math.max(last.x1, x1);
    } else {
      phrases.push({ text: item.str, x0, x1, line });
    }
  }
  return phrases.map((p) => ({ ...p, text: p.text.trim() })).filter((p) => p.text);
}

/** Merge phrases stacked over each other ("Debit" above "Amount( )") into cells. */
function cellsFromPhrases(phrases: Phrase[]): Column[] {
  const parent = phrases.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (let i = 0; i < phrases.length; i++) {
    for (let j = i + 1; j < phrases.length; j++) {
      if (phrases[i].line === phrases[j].line) continue;
      const overlap = Math.min(phrases[i].x1, phrases[j].x1) - Math.max(phrases[i].x0, phrases[j].x0);
      if (overlap > 0) parent[find(i)] = find(j);
    }
  }
  const groups = new Map<number, Phrase[]>();
  phrases.forEach((p, i) => {
    const root = find(i);
    groups.set(root, [...(groups.get(root) ?? []), p]);
  });
  const cells = [...groups.values()]
    .map((group) => {
      const ordered = [...group].sort((a, b) => a.line - b.line || a.x0 - b.x0);
      return {
        label: ordered.map((p) => p.text).join(' '),
        x0: Math.min(...group.map((p) => p.x0)),
        x1: Math.max(...group.map((p) => p.x1)),
      };
    })
    .sort((a, b) => a.x0 - b.x0);

  // Punctuation left behind by a glyph that didn't extract ("Amount(₹)"
  // arrives as "Amount(" and ")") belongs to the label on its left.
  const merged: { label: string; x0: number; x1: number }[] = [];
  for (const cell of cells) {
    const last = merged[merged.length - 1];
    if (last && !/[a-z0-9]/i.test(cell.label)) {
      last.label += cell.label;
      last.x1 = Math.max(last.x1, cell.x1);
    } else {
      merged.push({ ...cell });
    }
  }
  return merged.map((cell) => ({ ...cell, role: classifyHeaderLabel(cell.label) }));
}

/** A header has a date, a balance, and a way to tell debits from credits. */
function isCompleteHeader(columns: Column[]): boolean {
  const roles = new Set(columns.map((c) => c.role));
  const hasDate = roles.has('date') || roles.has('valueDate');
  const hasMoney =
    (roles.has('debit') && roles.has('credit')) || roles.has('amount') || roles.has('drcr');
  return hasDate && hasMoney && roles.has('balance') && columns.length >= 4;
}

/** A line that could be part of a header: only words, at least one we know. */
function isHeaderishLine(line: PdfLine): boolean {
  const phrases = phrasesOf(line.items, 0);
  if (phrases.length === 0) return false;
  if (phrases.some((p) => /\d/.test(p.text))) return false;
  return phrases.some((p) => classifyHeaderLabel(p.text) !== 'unknown');
}

function lineHeight(line: PdfLine): number {
  return Math.max(6, ...line.items.map((i) => i.height || 0));
}

function headerFrom(page: PdfPage, first: number, last: number): TableHeader | null {
  const phrases: Phrase[] = [];
  for (let i = first; i <= last; i++) phrases.push(...phrasesOf(page.lines[i].items, i));
  const columns = cellsFromPhrases(phrases);
  return isCompleteHeader(columns) ? { firstLine: first, lastLine: last, columns } : null;
}

/**
 * A taller header may only fill in columns: every column the shorter one
 * already understood must mean the same thing. This stops a first data
 * line such as "Credit interest" from being read as part of the header.
 */
function keepsMeanings(shorter: Column[], taller: Column[]): boolean {
  return shorter.every((col) => {
    if (col.role === 'unknown') return true;
    const same = taller.find((t) => Math.min(t.x1, col.x1) - Math.max(t.x0, col.x0) > 0);
    return same?.role === col.role;
  });
}

/** Roles that identify a table, for spotting the same header on later pages. */
export function headerSignature(columns: Column[]): string {
  const core = new Set<ColumnRole>(['date', 'valueDate', 'debit', 'credit', 'amount', 'drcr', 'balance']);
  return [...new Set(columns.map((c) => c.role).filter((r) => core.has(r)))].sort().join('|');
}

/**
 * The first header row on a page: up to three adjacent word-only lines that
 * together name a date, a balance and debit/credit (or amount) columns.
 * With `signature`, only a header for the same table counts, so a later
 * "linked accounts" table with dates and balances isn't mistaken for it.
 */
export function findHeader(page: PdfPage, signature?: string): TableHeader | null {
  const lines = page.lines;
  for (let start = 0; start < lines.length; start++) {
    if (!isHeaderishLine(lines[start])) continue;
    // The tallest valid window wins, so a header stacked over three lines
    // isn't cut short at two that already happen to look complete.
    let found: TableHeader | null = null;
    for (let end = start; end < Math.min(lines.length, start + MAX_HEADER_LINES); end++) {
      if (end > start) {
        if (!isHeaderishLine(lines[end])) break;
        const gap = lines[end].top - lines[end - 1].top;
        if (gap > 2.5 * Math.max(lineHeight(lines[end]), lineHeight(lines[end - 1]))) break;
      }
      const header = headerFrom(page, start, end);
      if (!header) continue;
      if (signature !== undefined && headerSignature(header.columns) !== signature) continue;
      if (found && !keepsMeanings(found.columns, header.columns)) break;
      found = header;
    }
    if (found) return found;
  }
  return null;
}

/**
 * Column index for an item, by its centre against boundaries halfway between
 * neighbouring header cells. -1 when it lies well outside the table.
 */
export function columnOf(item: PdfTextItem, columns: Column[]): number {
  const centre = item.x + item.width / 2;
  const first = columns[0];
  const last = columns[columns.length - 1];
  if (item.x + item.width < first.x0 - 30 || item.x > last.x1 + 60) return -1;
  for (let i = 0; i < columns.length - 1; i++) {
    const boundary = (columns[i].x1 + columns[i + 1].x0) / 2;
    if (centre < boundary) return i;
  }
  return columns.length - 1;
}

const MONEY_ROLES = new Set<ColumnRole>(['debit', 'credit', 'amount', 'drcr', 'balance']);

/**
 * One line split into its table cells (items per column index). `outside`
 * holds items that don't belong to one cell: beyond the table's edges, or
 * text sitting in a word column that runs on across a money column's header
 * (a sentence or another table's row, never a narration).
 */
export function cellsOfLine(
  line: PdfLine,
  columns: Column[],
): { cells: PdfTextItem[][]; outside: PdfTextItem[] } {
  const cells: PdfTextItem[][] = columns.map(() => []);
  const outside: PdfTextItem[] = [];
  for (const item of line.items) {
    const idx = columnOf(item, columns);
    const spills =
      idx >= 0 &&
      !MONEY_ROLES.has(columns[idx].role) &&
      columns.some(
        (c) => MONEY_ROLES.has(c.role) && item.x < c.x1 && item.x + item.width > c.x0 + 0.25 * (c.x1 - c.x0),
      );
    if (idx < 0 || spills) outside.push(item);
    else cells[idx].push(item);
  }
  return { cells, outside };
}
