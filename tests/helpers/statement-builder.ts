/**
 * Builds positioned statement text (what pdf-extract returns) from a plain
 * description of a table, so parser tests can cover layouts we have no PDF
 * for: stacked headers, wrapped cells, top-aligned or centred rows, page
 * breaks with or without a repeated header, personal details above the table.
 */
import type { PdfDocumentText, PdfLine, PdfPage, PdfTextItem } from '../../src/lib/pdf-text';

export const CHAR_W = 4.4;
export const FONT_H = 8;

export interface ColumnSpec {
  key: string;
  /** Header label, one string per stacked line, top first. */
  header: string[];
  x: number;
  width: number;
  align?: 'left' | 'right';
  /**
   * Which header line the label starts on, in half-line steps. 0 = top line,
   * 1 = halfway between lines 1 and 2 (a label centred against a two-line one).
   */
  headerOffset?: number;
}

/** A row: each cell is a string or the lines it wraps over. */
export type RowSpec = Record<string, string | string[]>;

export interface StatementSpec {
  columns: ColumnSpec[];
  rows: RowSpec[];
  /** Lines above the table on page 1 (name, address…), from the left margin. */
  preamble?: string[];
  /** Lines at the top of every later page, above any repeated header. */
  pageHeader?: string[];
  /** Lines after the table, from the left margin. */
  footer?: string[];
  rowsPerPage?: number;
  /** Repeat the column header on every page (default true). */
  repeatHeader?: boolean;
  /** Where a multi-line row's shorter cells sit (default 'top'). */
  wrap?: 'top' | 'centered';
  /** Line spacing inside a row, and extra space between rows. */
  lineSpacing?: number;
  rowPadding?: number;
}

function text(str: string, x: number, width: number, align: 'left' | 'right'): PdfTextItem {
  const w = str.length * CHAR_W;
  return { str, x: align === 'right' ? x + width - w : x, width: w, height: FONT_H };
}

export function buildStatement(spec: StatementSpec): PdfDocumentText {
  const L = spec.lineSpacing ?? 10;
  const pad = spec.rowPadding ?? 0;
  const perPage = spec.rowsPerPage ?? 1000;
  const repeatHeader = spec.repeatHeader ?? true;
  const pages: PdfPage[] = [];

  let placed: { top: number; item: PdfTextItem }[] = [];
  let top = 50;

  const flush = () => {
    const byTop = new Map<number, PdfTextItem[]>();
    for (const { top: t, item } of placed) byTop.set(t, [...(byTop.get(t) ?? []), item]);
    const lines: PdfLine[] = [...byTop.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([t, items]) => ({ top: t, items: items.sort((a, b) => a.x - b.x) }));
    pages.push({ width: 595, height: 842, lines });
    placed = [];
    top = 50;
  };
  const freeLine = (s: string) => {
    placed.push({ top, item: text(s, 30, s.length * CHAR_W, 'left') });
    top += L;
  };
  const header = () => {
    let height = 0;
    for (const col of spec.columns) {
      col.header.forEach((label, i) => {
        const t = top + ((col.headerOffset ?? 0) / 2 + i) * L;
        placed.push({ top: t, item: text(label, col.x, col.width, col.align ?? 'left') });
        height = Math.max(height, t - top + L);
      });
    }
    top += height + 4;
  };

  (spec.preamble ?? []).forEach(freeLine);
  if (spec.preamble?.length) top += L;
  header();

  spec.rows.forEach((row, index) => {
    if (index > 0 && index % perPage === 0) {
      flush();
      (spec.pageHeader ?? []).forEach(freeLine);
      if (spec.pageHeader?.length) top += L;
      if (repeatHeader) header();
    }
    const cells = spec.columns.map((col) => {
      const v = row[col.key];
      return v === undefined ? [] : Array.isArray(v) ? v : [v];
    });
    const n = Math.max(1, ...cells.map((c) => c.length));
    spec.columns.forEach((col, i) => {
      const lines = cells[i];
      const offset = spec.wrap === 'centered' ? ((n - lines.length) / 2) * L : 0;
      lines.forEach((s, j) => {
        placed.push({
          top: top + offset + j * L,
          item: text(s, col.x, col.width, col.align ?? 'left'),
        });
      });
    });
    top += n * L + pad;
  });

  if (spec.footer?.length) {
    top += L;
    spec.footer.forEach(freeLine);
  }
  flush();

  return {
    pages,
    totalPages: pages.length,
    pageCharCounts: pages.map((p) =>
      p.lines.reduce((n, l) => n + l.items.reduce((m, i) => m + i.str.length, 0), 0),
    ),
  };
}
