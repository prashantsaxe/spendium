/**
 * Reads a bank statement's transaction table from positioned PDF text.
 *
 * No bank's layout is written in here. The table is found by its header row
 * (statement-layout), each word is placed in a column by where it sits, a row
 * starts wherever the date column holds a date, and wrapped narration lines
 * are given to the right row by spacing. The running balance then checks
 * every row, so a misread shows up as a row that doesn't add up instead of a
 * silently wrong total.
 *
 * Privacy: everything above the header row (name, address, account number)
 * is never read into a row or into `text`; only the totals figures are
 * pulled from it.
 */
import { lineText, type PdfDocumentText, type PdfLine, type PdfTextItem } from './pdf-text';
import {
  cellsOfLine,
  findHeader,
  headerSignature,
  type Column,
  type ColumnRole,
  type TableHeader,
} from './statement-layout';
import {
  maskIdentifiers,
  parseAmount,
  parseDate,
  parseMarker,
  round2,
  signedBalance,
  type ParsedAmount,
} from './statement-values';
import { vendorName } from './vendor';

export type TransactionType = 'debit' | 'credit';

export interface ParsedTransaction {
  date: string;
  particulars: string;
  matchKey: string;
  counterparty: string | null;
  amount: number;
  type: TransactionType;
  category: 'Other';
  tags: string[];
  isClarificationNeeded: boolean;
  userNotes: string | null;
}

export interface ReportRow extends ParsedTransaction {
  /** 1-based position in the table as printed. */
  si: number;
  statedBalance: number | null;
  /** Reference / transaction-id column text, when the table has one. */
  reference: string | null;
}

export interface RowIssue {
  si: number;
  date: string;
  particulars: string;
  detail: string;
}

export interface Divergence {
  si: number;
  date: string;
  particulars: string;
  statedBalance: number;
  expectedBalance: number;
  amount: number;
  type: TransactionType;
}

export type WrapMode = 'top' | 'centered' | 'bottom';

export interface ParseDiagnostics {
  /** The header that was recognised (labels and meanings only, never data). */
  header: { page: number; columns: { label: string; role: ColumnRole }[] };
  /** Where a row's wrapped narration sits relative to its date line. */
  wrapMode: WrapMode;
  wrapModeFrom: 'spacing' | 'layout';
  order: 'oldest-first' | 'newest-first';
  openingBalanceFrom: 'row' | 'summary' | 'first-row' | 'none';
  /** Lines dropped above the header row(s), on every page. */
  linesAboveHeader: number;
  /** Lines inside the table area that were neither rows nor narration. */
  skippedLines: number;
  /** Rows whose stated balance doesn't follow from the one before. */
  unbalancedRows: RowIssue[];
  /** Rows that couldn't be read fully (no amount, both columns filled). */
  rowIssues: RowIssue[];
  /** UPI narrations saying /DR/ on a credit or /CR/ on a debit. Informational. */
  markerMismatches: RowIssue[];
  firstDivergence: Divergence | null;
}

export interface ParseResult {
  transactions: ParsedTransaction[];
  rows: ReportRow[];
  totals: {
    opening: number | null;
    closing: number | null;
    statedDebits: number | null;
    statedCredits: number | null;
    parsedDebits: number;
    parsedCredits: number;
  };
  diagnostics: ParseDiagnostics;
  /** Every row adds up and any totals the statement prints match. */
  verified: boolean;
  /** The table as read (header and rows only), identifiers masked. Safe to store and show. */
  text: string;
}

/** No transaction table could be found: the layout isn't one we can read. */
export class StatementLayoutError extends Error {}

const TOLERANCE = 0.01;
const PAGE_MARKER_RE = /^(?:page\s*:?\s*)?\d+\s*(?:of|\/)\s*\d+$|^page\s*:?\s*\d+$/i;
const OPENING_RE = /\b(?:opening\s+balance|balance\s+(?:b\/?f|brought\s+forward)|b\/f|brought\s+forward)\b/i;
const TABLE_END_RE =
  /\btotal\s*(?:debits?|credits?|withdrawals?|deposits?|dr|cr)\b|\bclosing\s+balance\b|\bgrand\s+total\b|^totals?\s*:?$/i;
/** Payment-channel prefixes common to Indian statements: a line starting so begins a narration. */
const CHANNEL_START_RE =
  /^(?:UPI[A-Z]*|IMPS[A-Z]*|NEFT|RTGS|POS|ATM|ACH|NACH|ECS|BIL|BILLPAY|CHQ|CLG|REFUND|NFS|MMT|TRF|INT\b)/i;
const INLINE_DR_CR_RE = /\/(?:DR|CR)\//;

export function normalizeMatchKey(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function nearly(a: number, b: number): boolean {
  return Math.abs(a - b) <= TOLERANCE;
}

// --- reading lines ------------------------------------------------------------

/** Where a line's narration text ends, to tell a word wrap from a mid-word break. */
interface NarrationFit {
  /** Right edge of the narration text, measured from the column's left edge. */
  end: number;
  /** Average character width on this line. */
  charW: number;
}

interface AnchorEntry {
  kind: 'anchor';
  page: number;
  top: number;
  text: string;
  opening: boolean;
  date: string | null;
  dateCarried: boolean;
  inline: string;
  inlineFit: NarrationFit | null;
  reference: string;
  debit: ParsedAmount | null;
  credit: ParsedAmount | null;
  amount: ParsedAmount | null;
  marker: 'cr' | 'dr' | null;
  balance: ParsedAmount | null;
  before: ContEntry[];
  after: ContEntry[];
}

interface ContEntry {
  kind: 'cont';
  page: number;
  top: number;
  text: string;
  narration: string;
  narrationFit: NarrationFit | null;
  /** Every word sits in the narration column. */
  narrationOnly: boolean;
}

type Entry = AnchorEntry | ContEntry;

type LineRead =
  | { kind: 'marker' }
  | { kind: 'end' }
  | { kind: 'anchor'; entry: AnchorEntry }
  | { kind: 'cont'; entry: ContEntry }
  | { kind: 'other' };

/** A money cell, with 0.00 read as empty (some banks print it in the unused column). */
function money(text: string): ParsedAmount | null {
  const a = parseAmount(text);
  return a && a.value > 0 ? a : null;
}

function narrationFit(cells: PdfTextItem[][], columns: Column[]): NarrationFit | null {
  let end = -Infinity;
  let width = 0;
  let chars = 0;
  columns.forEach((column, i) => {
    if (column.role !== 'narration') return;
    for (const item of cells[i]) {
      end = Math.max(end, item.x + item.width - column.x0);
      width += item.width;
      chars += item.str.length;
    }
  });
  return chars > 0 ? { end, charW: width / chars } : null;
}

function readLine(line: PdfLine, page: number, columns: Column[], lastDate: string | null): LineRead {
  const text = lineText(line.items);
  if (!text || PAGE_MARKER_RE.test(text)) return { kind: 'marker' };

  const { cells, outside } = cellsOfLine(line, columns);
  const fit = narrationFit(cells, columns);
  const byRole = new Map<ColumnRole, string>();
  columns.forEach((column, i) => {
    const cell = lineText(cells[i]);
    if (!cell) return;
    const prev = byRole.get(column.role);
    byRole.set(column.role, prev ? `${prev} ${cell}` : cell);
  });
  const get = (role: ColumnRole) => byRole.get(role) ?? '';

  const dateText = get('date') || get('valueDate');
  const date = parseDate(dateText);
  if (!date && TABLE_END_RE.test(text)) return { kind: 'end' };

  const debit = money(get('debit'));
  const credit = money(get('credit'));
  let amount = money(get('amount'));
  const drcrText = get('drcr');
  let marker = parseMarker(drcrText);
  if (!amount && !marker && drcrText) {
    amount = money(drcrText);
    marker = amount?.marker ?? null;
  }
  const balance = parseAmount(get('balance'));
  const hasMoney = Boolean(debit || credit || amount);
  const moneyText = Boolean(get('debit') || get('credit') || get('amount') || get('balance'));

  const anchor = (opening: boolean, rowDate: string | null, carried: boolean): LineRead => ({
    kind: 'anchor',
    entry: {
      kind: 'anchor',
      page,
      top: line.top,
      text,
      opening,
      date: rowDate,
      dateCarried: carried,
      inline: get('narration'),
      inlineFit: fit,
      reference: get('reference'),
      debit,
      credit,
      amount,
      marker,
      balance,
      before: [],
      after: [],
    },
  });

  if (balance && !hasMoney && OPENING_RE.test(text)) return anchor(true, date, false);
  if (date && (hasMoney || balance)) return anchor(false, date, false);
  // Some banks print the date only on a day's first row.
  if (!date && !dateText && hasMoney && balance && lastDate) return anchor(false, lastDate, true);
  // A wrapped line may carry a time or a split date in the date column, nothing else.
  const dateColumnOk = !dateText || /^[\d:./\-\s]+(?:[ap]\.?m\.?)?$/i.test(dateText);
  if (!date && !moneyText && outside.length === 0 && dateColumnOk) {
    const narrationOnly = columns.every((c, i) => c.role === 'narration' || cells[i].length === 0);
    return {
      kind: 'cont',
      entry: {
        kind: 'cont',
        page,
        top: line.top,
        text,
        narration: get('narration'),
        narrationFit: fit,
        narrationOnly,
      },
    };
  }
  return { kind: 'other' };
}

// --- walking the table --------------------------------------------------------

function typicalLineSpacing(doc: PdfDocumentText, page: number, from: number): number {
  const lines = doc.pages[page].lines;
  const diffs: number[] = [];
  for (let i = from + 1; i < lines.length; i++) {
    const d = lines[i].top - lines[i - 1].top;
    if (d > 3 && d < 40) diffs.push(d);
  }
  if (diffs.length === 0) return 10;
  diffs.sort((a, b) => a - b);
  return diffs[Math.floor(diffs.length / 2)];
}

interface TableRead {
  header: TableHeader;
  headerPage: number;
  entries: Entry[];
  textLines: string[];
  linesAboveHeader: number;
  skippedLines: number;
  spacing: number;
}

function readTable(doc: PdfDocumentText): TableRead {
  let headerPage = -1;
  let header: TableHeader | null = null;
  for (let p = 0; p < doc.pages.length && !header; p++) {
    header = findHeader(doc.pages[p]);
    if (header) headerPage = p;
  }
  if (!header) {
    throw new StatementLayoutError('No transaction table header (date, amount and balance columns) found.');
  }

  const signature = headerSignature(header.columns);
  const spacing = typicalLineSpacing(doc, headerPage, header.lastLine);
  const maxGap = 3.5 * spacing;

  let columns = header.columns;
  let linesAboveHeader = header.firstLine;
  for (let p = 0; p < headerPage; p++) linesAboveHeader += doc.pages[p].lines.length;
  let skippedLines = 0;
  const entries: Entry[] = [];
  const textLines: string[] = [];
  let lastDate: string | null = null;
  let ended = false;

  for (let p = headerPage; p < doc.pages.length && !ended; p++) {
    const page = doc.pages[p];
    let start = 0;
    let lastTop: number | null = null;
    const pageHeader = p === headerPage ? header : findHeader(page, signature);
    if (pageHeader) {
      columns = pageHeader.columns;
      start = pageHeader.lastLine + 1;
      lastTop = page.lines[pageHeader.lastLine].top;
      if (p !== headerPage) linesAboveHeader += pageHeader.firstLine;
      if (textLines.length > 0) textLines.push('');
      for (let i = pageHeader.firstLine; i <= pageHeader.lastLine; i++) {
        textLines.push(lineText(page.lines[i].items));
      }
    } else if (textLines.length > 0) {
      textLines.push('');
    }

    let anchorsOnPage = 0;
    /** Narration lines not yet known to belong to the table. */
    let held: ContEntry[] = [];
    let interrupted = false;

    const commit = (entry: Entry) => {
      entries.push(entry);
      textLines.push(entry.text);
      lastTop = entry.top;
    };

    for (let i = start; i < page.lines.length; i++) {
      const read = readLine(page.lines[i], p, columns, lastDate);
      if (read.kind === 'marker') continue;
      if (read.kind === 'end') {
        if (entries.some((e) => e.kind === 'anchor')) {
          ended = true;
          break;
        }
        skippedLines++;
        continue;
      }
      if (read.kind === 'anchor') {
        const entry = read.entry;
        if (held.length > 0) {
          const lastHeld = held[held.length - 1];
          if (entry.top - lastHeld.top <= maxGap) held.forEach(commit);
          else skippedLines += held.length;
          held = [];
        }
        interrupted = false;
        commit(entry);
        anchorsOnPage++;
        if (entry.date) lastDate = entry.date;
        continue;
      }
      if (read.kind === 'cont' && (pageHeader || anchorsOnPage > 0 || read.entry.narrationOnly)) {
        const entry = read.entry;
        const gapOk = lastTop === null || entry.top - lastTop <= maxGap;
        if (anchorsOnPage > 0 && !interrupted && gapOk && held.length === 0) {
          commit(entry);
          continue;
        }
        if (anchorsOnPage > 0) interrupted = true;
        const lastHeld = held[held.length - 1];
        const chainTop = lastHeld?.top ?? lastTop;
        if (held.length > 0 && chainTop !== null && entry.top - chainTop > maxGap) {
          skippedLines += held.length;
          held = [];
        }
        held.push(entry);
        continue;
      }
      // Something that isn't a row: a sub-total, a footer, a stray line.
      skippedLines += 1 + held.length;
      held = [];
      if (anchorsOnPage > 0) interrupted = true;
      else lastTop = null;
    }
    skippedLines += held.length;
  }

  return { header, headerPage, entries, textLines, linesAboveHeader, skippedLines, spacing };
}

// --- giving wrapped lines to rows ---------------------------------------------

interface Gap {
  a: AnchorEntry | null;
  lines: ContEntry[];
  b: AnchorEntry | null;
  samePage: boolean;
}

function gapsOf(entries: Entry[]): Gap[] {
  const gaps: Gap[] = [];
  let prev: AnchorEntry | null = null;
  let lines: ContEntry[] = [];
  for (const entry of entries) {
    if (entry.kind === 'cont') {
      lines.push(entry);
      continue;
    }
    if (lines.length > 0) {
      const samePage = prev !== null && lines.every((l) => l.page === prev!.page) && entry.page === prev.page;
      gaps.push({ a: prev, lines, b: entry, samePage });
    }
    prev = entry;
    lines = [];
  }
  if (lines.length > 0) gaps.push({ a: prev, lines, b: null, samePage: true });
  return gaps;
}

/** The row break inside a same-page gap, when spacing shows it plainly. */
function spacingSplit(gap: Gap, spacing: number): number | null {
  if (!gap.a || !gap.b || !gap.samePage) return null;
  const tops = [gap.a.top, ...gap.lines.map((l) => l.top), gap.b.top];
  const diffs = tops.slice(1).map((t, i) => t - tops[i]);
  let best = 0;
  for (let i = 1; i < diffs.length; i++) if (diffs[i] > diffs[best]) best = i;
  const second = Math.max(...diffs.filter((_, i) => i !== best));
  return diffs[best] - second > Math.max(1.5, 0.2 * spacing) ? best : null;
}

function detectWrapMode(
  gaps: Gap[],
  entries: Entry[],
  spacing: number,
): { mode: WrapMode; from: 'spacing' | 'layout' } {
  let withA = 0;
  let withB = 0;
  let evidence = 0;
  for (const gap of gaps) {
    const s = spacingSplit(gap, spacing);
    if (s === null) continue;
    evidence++;
    if (s > 0) withA++;
    if (gap.lines.length - s > 0) withB++;
  }
  if (evidence >= 2) {
    if (withB / evidence <= 0.1) return { mode: 'top', from: 'spacing' };
    if (withA / evidence <= 0.1) return { mode: 'bottom', from: 'spacing' };
    return { mode: 'centered', from: 'spacing' };
  }

  const rows = entries.filter((e): e is AnchorEntry => e.kind === 'anchor' && !e.opening);
  const emptyInline = rows.filter((r) => !r.inline).length / Math.max(1, rows.length);
  const leading = gaps.some((g) => g.a === null || g.a.opening);
  const trailing = gaps.some((g) => g.b === null);
  if (emptyInline > 0.2) return { mode: 'centered', from: 'layout' };
  if (leading && !trailing) return { mode: 'bottom', from: 'layout' };
  return { mode: 'top', from: 'layout' };
}

/** How many of a gap's lines go to the row above (the rest go below). */
function splitGap(gap: Gap, mode: WrapMode, spacing: number): number {
  const k = gap.lines.length;
  if (!gap.a || gap.a.opening) return 0;
  if (!gap.b) return k;
  const plain = spacingSplit(gap, spacing);
  if (plain !== null) return plain;
  if (mode === 'top') return k;
  if (mode === 'bottom') return 0;

  // Centered. Across a page break, lines left on the upper row's page are
  // its tail; the new page's lines are placed as if they followed on.
  let i = 0;
  if (!gap.samePage) while (i < k && gap.lines[i].page === gap.a.page) i++;
  if (i === k) return k;
  const aTop = gap.samePage ? gap.a.top : gap.lines[i].top - spacing;
  const bTop = gap.b.top;
  // Each line goes to the nearer row; a tie goes below only if the line
  // reads like the start of a narration.
  for (let j = i; j < k; j++) {
    const line = gap.lines[j];
    const toA = line.top - aTop;
    const toB = bTop - line.top;
    const tie = Math.abs(toA - toB) <= 0.25 * spacing;
    const goesBelow = tie
      ? CHANNEL_START_RE.test(line.narration) || INLINE_DR_CR_RE.test(line.narration)
      : toB < toA;
    if (goesBelow) return j;
  }
  return k;
}

// --- joining wrapped narration -------------------------------------------------

/** The widest any narration line runs: where the bank's renderer wraps. */
function narrationWrapWidth(entries: Entry[]): number {
  let width = 0;
  for (const e of entries) {
    const fit = e.kind === 'anchor' ? e.inlineFit : e.narrationFit;
    if (fit) width = Math.max(width, fit.end);
  }
  return width;
}

interface NarrationPart {
  text: string;
  fit: NarrationFit | null;
}

/** Room left at the end of a line, in points, before the wrap width. */
function roomAfter(part: NarrationPart, wrapWidth: number): number {
  return part.fit ? wrapWidth - part.fit.end : 0;
}

/**
 * Whether the bank wraps narration at word boundaries (spaces, or after a
 * hyphen). Such a renderer only breaks when the next word won't fit, so a
 * break with room to spare for the next line's first word means the lines
 * were cut some other way (mid-word, or at a fixed character count).
 */
function wrapsAtWords(rows: NarrationPart[][], wrapWidth: number): boolean {
  let breaks = 0;
  let contradictions = 0;
  for (const parts of rows) {
    for (let i = 1; i < parts.length; i++) {
      const prev = parts[i - 1];
      if (!prev.fit || prev.text.endsWith('-')) continue;
      const firstWord = parts[i].text.match(/^[^\s-]*-?/)?.[0] ?? '';
      const needed = (firstWord.length + 1) * prev.fit.charW;
      breaks++;
      if (roomAfter(prev, wrapWidth) > needed + 0.5 * prev.fit.charW) contradictions++;
    }
  }
  return breaks > 0 && contradictions <= Math.max(1, 0.05 * breaks);
}

/**
 * Joins a row's narration lines. Some banks break a line wherever it fills
 * the column, mid-word; others wrap at a space, leaving the line short. In a
 * word-wrapped table, a line that stops well short of the widest line broke
 * at a space and the next follows with one; a full line, or one ending in a
 * separator, continues without.
 */
function joinNarration(parts: NarrationPart[], wrapWidth: number, wordWrapped: boolean): string {
  let out = '';
  let prev: NarrationPart | null = null;
  for (const part of parts) {
    if (prev) {
      const wrappedAtSpace =
        wordWrapped &&
        prev.fit !== null &&
        roomAfter(prev, wrapWidth) > 1.5 * prev.fit.charW &&
        !/[-/:,.(]$/.test(prev.text) &&
        !/^[-/:,.)]/.test(part.text);
      out += wrappedAtSpace ? ' ' : '';
    }
    out += part.text;
    prev = part;
  }
  return out;
}

// --- debits, credits and the balance walk -------------------------------------

function extractFigure(lines: string[], re: RegExp): ParsedAmount | null {
  for (const line of lines) {
    const m = line.match(re);
    if (m) {
      const a = parseAmount(m[1]);
      if (a) return a;
    }
  }
  return null;
}

function allLineTexts(doc: PdfDocumentText): string[] {
  return doc.pages.flatMap((page) => page.lines.map((l) => lineText(l.items)));
}

export function parseStatement(doc: PdfDocumentText): ParseResult {
  const table = readTable(doc);
  const gaps = gapsOf(table.entries);
  const wrap = detectWrapMode(gaps, table.entries, table.spacing);
  for (const gap of gaps) {
    const s = splitGap(gap, wrap.mode, table.spacing);
    if (gap.a) gap.a.after.push(...gap.lines.slice(0, s));
    if (gap.b) gap.b.before.push(...gap.lines.slice(s));
  }
  const narrationOf = (a: AnchorEntry): NarrationPart[] =>
    [
      ...a.before.map((l) => ({ text: l.narration, fit: l.narrationFit })),
      { text: a.inline, fit: a.inlineFit },
      ...a.after.map((l) => ({ text: l.narration, fit: l.narrationFit })),
    ].filter((part) => part.text);
  const wrapWidth = narrationWrapWidth(table.entries);
  const wordWrapped = wrapsAtWords(
    table.entries.filter((e): e is AnchorEntry => e.kind === 'anchor').map(narrationOf),
    wrapWidth,
  );

  const anchors = table.entries.filter((e): e is AnchorEntry => e.kind === 'anchor');
  const openingRow = anchors.find((a) => a.opening && a.balance);
  const rowsInPrintOrder = anchors
    .filter((a) => !a.opening)
    .map((a, i) => ({ anchor: a, si: i + 1 }));

  // Figures the statement prints about itself, read from anywhere in it
  // (numbers only; the summary often sits in the cut-away top section).
  const texts = allLineTexts(doc);
  const amountRe = '(\\(?-?[\\d,]+\\.\\d{2}\\)?(?:\\s*(?:Cr|Dr)\\b)?)';
  const statedDebits = extractFigure(
    texts,
    new RegExp(`total\\s*(?:debits?|withdrawals?|dr)\\b.*?${amountRe}`, 'i'),
  );
  const statedCredits = extractFigure(
    texts,
    new RegExp(`total\\s*(?:credits?|deposits?|cr)\\b.*?${amountRe}`, 'i'),
  );
  const closingFig = extractFigure(texts, new RegExp(`closing\\s*balance\\b.*?${amountRe}`, 'i'));
  const openingFig = extractFigure(texts, new RegExp(`opening\\s*balance\\b.*?${amountRe}`, 'i'));

  const rowIssues: RowIssue[] = [];
  const issue = (si: number, a: AnchorEntry, particulars: string, detail: string): RowIssue => ({
    si,
    date: a.date ?? '',
    particulars,
    detail,
  });

  type Draft = {
    si: number;
    anchor: AnchorEntry;
    particulars: string;
    amount: number;
    type: TransactionType | null;
    balance: number | null;
  };
  let drafts: Draft[] = [];
  for (const { anchor: a, si } of rowsInPrintOrder) {
    const particulars = joinNarration(narrationOf(a), wrapWidth, wordWrapped);
    let amount: number | null = null;
    let type: TransactionType | null = null;
    if (a.debit && a.credit) {
      rowIssues.push(issue(si, a, particulars, 'both debit and credit columns hold an amount'));
      amount = a.debit.value;
    } else if (a.debit) {
      amount = a.debit.value;
      type = 'debit';
    } else if (a.credit) {
      amount = a.credit.value;
      type = 'credit';
    } else if (a.amount) {
      amount = a.amount.value;
      const marker = a.marker ?? a.amount.marker;
      type = marker === 'cr' ? 'credit' : marker === 'dr' ? 'debit' : a.amount.sign === -1 ? 'debit' : null;
    }
    if (amount === null) {
      rowIssues.push(issue(si, a, particulars, 'no amount found'));
      continue;
    }
    drafts.push({
      si,
      anchor: a,
      particulars,
      amount,
      type,
      balance: a.balance ? signedBalance(a.balance) : null,
    });
  }

  // Newest-first statements: whichever order the balances agree with wins.
  const stepFits = (prev: number, d: Draft) => {
    if (d.balance === null) return false;
    const delta = d.balance - prev;
    if (d.type === 'credit') return nearly(delta, d.amount);
    if (d.type === 'debit') return nearly(delta, -d.amount);
    return nearly(Math.abs(delta), d.amount);
  };
  let forward = 0;
  let backward = 0;
  for (let i = 1; i < drafts.length; i++) {
    const before = drafts[i - 1].balance;
    const after = drafts[i].balance;
    if (before !== null && stepFits(before, drafts[i])) forward++;
    if (after !== null && stepFits(after, drafts[i - 1])) backward++;
  }
  const order = backward > forward ? 'newest-first' : 'oldest-first';
  if (order === 'newest-first') drafts = [...drafts].reverse();

  let opening: number | null = null;
  let openingBalanceFrom: ParseDiagnostics['openingBalanceFrom'] = 'none';
  if (openingRow?.balance) {
    opening = signedBalance(openingRow.balance);
    openingBalanceFrom = 'row';
  } else if (openingFig) {
    opening = signedBalance(openingFig);
    openingBalanceFrom = 'summary';
  } else {
    const first = drafts[0];
    if (first && first.balance !== null && first.type) {
      opening = round2(first.balance + (first.type === 'credit' ? -first.amount : first.amount));
      openingBalanceFrom = 'first-row';
    }
  }

  const unbalancedRows: RowIssue[] = [];
  const markerMismatches: RowIssue[] = [];
  let firstDivergence: Divergence | null = null;
  const rows: ReportRow[] = [];
  let prev = opening;
  let parsedDebits = 0;
  let parsedCredits = 0;

  for (const d of drafts) {
    const a = d.anchor;
    let type = d.type;
    if (!type) {
      if (prev !== null && d.balance !== null && nearly(Math.abs(d.balance - prev), d.amount)) {
        type = d.balance >= prev ? 'credit' : 'debit';
      } else {
        type = 'debit';
        rowIssues.push(issue(d.si, a, d.particulars, 'could not tell debit from credit'));
      }
    }
    const expected = prev === null ? null : round2(prev + (type === 'credit' ? d.amount : -d.amount));
    let unbalanced = false;
    if (d.balance !== null && expected !== null && !nearly(expected, d.balance)) {
      unbalanced = true;
      unbalancedRows.push(
        issue(
          d.si,
          a,
          d.particulars,
          `expected balance ${expected.toFixed(2)}, statement says ${d.balance.toFixed(2)}`,
        ),
      );
      firstDivergence ??= {
        si: d.si,
        date: a.date ?? '',
        particulars: d.particulars,
        statedBalance: d.balance,
        expectedBalance: expected,
        amount: d.amount,
        type,
      };
    }
    prev = d.balance ?? expected;

    if (/\/DR\//.test(d.particulars) && type !== 'debit') {
      markerMismatches.push(issue(d.si, a, d.particulars, `narration has /DR/ but row is a ${type}`));
    }
    if (/\/CR\//.test(d.particulars) && type !== 'credit') {
      markerMismatches.push(issue(d.si, a, d.particulars, `narration has /CR/ but row is a ${type}`));
    }

    if (type === 'credit') parsedCredits = round2(parsedCredits + d.amount);
    else parsedDebits = round2(parsedDebits + d.amount);

    rows.push({
      date: a.date ?? '',
      particulars: d.particulars,
      matchKey: normalizeMatchKey(d.particulars),
      counterparty: vendorName(d.particulars),
      amount: d.amount,
      type,
      category: 'Other',
      tags: [],
      isClarificationNeeded: unbalanced,
      userNotes: null,
      si: d.si,
      statedBalance: d.balance,
      reference: a.reference || null,
    });
  }

  const closing = closingFig ? signedBalance(closingFig) : null;
  const totals = {
    opening,
    closing,
    statedDebits: statedDebits?.value ?? null,
    statedCredits: statedCredits?.value ?? null,
    parsedDebits,
    parsedCredits,
  };
  const totalsOk =
    (totals.statedDebits === null || nearly(parsedDebits, totals.statedDebits)) &&
    (totals.statedCredits === null || nearly(parsedCredits, totals.statedCredits)) &&
    (closing === null || opening === null || nearly(round2(opening + parsedCredits - parsedDebits), closing));

  const verified =
    rows.length > 0 && totalsOk && unbalancedRows.length === 0 && rowIssues.length === 0;

  const transactions: ParsedTransaction[] = rows.map((r) => ({
    date: r.date,
    particulars: r.particulars,
    matchKey: r.matchKey,
    counterparty: r.counterparty,
    amount: r.amount,
    type: r.type,
    category: r.category,
    tags: r.tags,
    isClarificationNeeded: r.isClarificationNeeded,
    userNotes: r.userNotes,
  }));

  return {
    transactions,
    rows,
    totals,
    diagnostics: {
      header: {
        page: table.headerPage + 1,
        columns: table.header.columns.map((c) => ({ label: c.label, role: c.role })),
      },
      wrapMode: wrap.mode,
      wrapModeFrom: wrap.from,
      order,
      openingBalanceFrom,
      linesAboveHeader: table.linesAboveHeader,
      skippedLines: table.skippedLines,
      unbalancedRows,
      rowIssues,
      markerMismatches,
      firstDivergence,
    },
    verified,
    text: maskIdentifiers(table.textLines.join('\n')),
  };
}
