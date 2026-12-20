/**
 * Positioned PDF text, as pdf-extract produces it. Pure types and helpers
 * (no pdf.js import), so the parser and its tests can use them anywhere.
 */

/** One run of text as pdf.js placed it. x and width are in PDF points. */
export interface PdfTextItem {
  str: string;
  x: number;
  width: number;
  /** Font height, roughly; used to judge word spacing. */
  height: number;
}

/** Items sharing a baseline. `top` is the baseline's distance from the page top. */
export interface PdfLine {
  top: number;
  /** Sorted left to right. */
  items: PdfTextItem[];
}

export interface PdfPage {
  width: number;
  height: number;
  /** Sorted top to bottom. */
  lines: PdfLine[];
}

/**
 * The whole document with positions kept. Nothing is removed at this stage:
 * the privacy cut happens in parse-statement, at the table's header row, and
 * only what survives that cut is ever stored or sent anywhere.
 */
export interface PdfDocumentText {
  pages: PdfPage[];
  totalPages: number;
  pageCharCounts: number[];
}

/** Text of a run of items, with a space wherever they have a visible gap. */
export function lineText(items: readonly PdfTextItem[]): string {
  let text = '';
  let prevEnd: number | null = null;
  for (const item of items) {
    if (prevEnd !== null) text += item.x - prevEnd > 1 ? ' ' : '';
    text += item.str;
    prevEnd = item.x + item.width;
  }
  return text.replace(/\s{2,}/g, ' ').trim();
}
