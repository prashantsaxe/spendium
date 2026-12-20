import path from 'node:path';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import * as pdfjsWorkerModule from 'pdfjs-dist/legacy/build/pdf.worker.mjs';
import type { PdfDocumentText, PdfLine, PdfPage, PdfTextItem } from './pdf-text';

export type { PdfDocumentText } from './pdf-text';

// Turbopack statically rewrites `createRequire(...).resolve("pkg")` into a
// module id (a number), breaking path.dirname. Obtain createRequire through
// process.getBuiltinModule so .resolve stays a real filesystem lookup — the
// same trick pdf.js itself uses.
const nodeModule = (
  process as unknown as { getBuiltinModule(id: string): typeof import('node:module') }
).getBuiltinModule('node:module');
const require_ = nodeModule.createRequire(import.meta.url);

// pdfjs-dist v6 has no "disable worker" flag. In Node it always runs an
// in-process fake worker whose handler is resolved from
// `globalThis.pdfjsWorker.WorkerMessageHandler` FIRST, and only otherwise via
// `import(workerSrc)` — a dynamic import Turbopack intercepts and breaks.
// Register the handler explicitly (covering ESM-namespace and interop shapes)
// and leave workerSrc empty so no worker file is ever requested.
const workerHandler =
  (pdfjsWorkerModule as { WorkerMessageHandler?: unknown }).WorkerMessageHandler ??
  (pdfjsWorkerModule as { default?: { WorkerMessageHandler?: unknown } }).default
    ?.WorkerMessageHandler;

if (process.env.NODE_ENV !== 'production') {
  console.log('[ingest] WorkerMessageHandler type:', typeof workerHandler);
}

if (typeof workerHandler !== 'function') {
  throw new Error(
    '[ingest] pdf.worker.mjs did not expose WorkerMessageHandler — PDF extraction cannot run.',
  );
}

(globalThis as typeof globalThis & { pdfjsWorker?: unknown }).pdfjsWorker = {
  WorkerMessageHandler: workerHandler,
};
pdfjs.GlobalWorkerOptions.workerSrc = '';

// On Node, font/cmap data is read from disk with fs.readFile, so these must be
// plain filesystem paths (not file:// URLs) with a trailing separator.
const PDFJS_ROOT = path.dirname(require_.resolve('pdfjs-dist/package.json'));
const STANDARD_FONT_DATA_URL = `${path.join(PDFJS_ROOT, 'standard_fonts')}${path.sep}`;
const CMAP_URL = `${path.join(PDFJS_ROOT, 'cmaps')}${path.sep}`;

/** Max baseline-Y distance (PDF points) for items to count as the same line. */
export const LINE_Y_TOLERANCE_PT = 3;

/** Below this many non-whitespace chars, treat the PDF as image-only. */
export const MIN_TEXT_CHARS = 50;

/** Lifetime of rawText on a statements row. */
export const RAW_TEXT_TTL_DAYS = 14;

export type IngestionErrorCode = 'PASSWORD_REQUIRED' | 'INCORRECT_PASSWORD';

export class IngestionError extends Error {
  constructor(
    message: string,
    readonly code?: IngestionErrorCode,
  ) {
    super(message);
  }
}

interface PositionedItem extends PdfTextItem {
  y: number;
}

/**
 * Some PDFs draw a whole table row as one text run, padding the columns
 * with spaces. Split such runs at every 2+ space gap, placing each piece by
 * its share of the run's width, so each column's text gets its own item.
 */
function splitAtWideSpaces(item: PositionedItem): PositionedItem[] {
  if (!/\S\s{2,}\S/.test(item.str)) return [item];
  const charWidth = item.width / item.str.length;
  const pieces: PositionedItem[] = [];
  for (const m of item.str.matchAll(/\S+(?:\s\S+)*/g)) {
    pieces.push({
      ...item,
      str: m[0],
      x: item.x + (m.index ?? 0) * charWidth,
      width: m[0].length * charWidth,
    });
  }
  return pieces;
}

function groupIntoLines(items: PositionedItem[], pageHeight: number): PdfLine[] {
  const sorted = [...items].sort((a, b) => b.y - a.y || a.x - b.x);
  const lines: { anchorY: number; items: PositionedItem[] }[] = [];

  for (const item of sorted) {
    const current = lines[lines.length - 1];
    if (current && Math.abs(item.y - current.anchorY) <= LINE_Y_TOLERANCE_PT) {
      current.items.push(item);
    } else {
      lines.push({ anchorY: item.y, items: [item] });
    }
  }

  return lines.map(({ anchorY, items: lineItems }) => ({
    top: pageHeight - anchorY,
    items: [...lineItems]
      .sort((a, b) => a.x - b.x)
      .map(({ str, x, width, height }) => ({ str, x, width, height })),
  }));
}

export function classifyPdfError(error: unknown): IngestionError {
  const name = error instanceof Error ? error.name : '';
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? (error as { code?: unknown }).code
      : undefined;
  if (name === 'PasswordException') {
    if (code === pdfjs.PasswordResponses.INCORRECT_PASSWORD) {
      return new IngestionError(
        'That password didn’t unlock this PDF. Please check and try again.',
        'INCORRECT_PASSWORD',
      );
    }
    return new IngestionError(
      'This PDF is password-protected. Enter its password to unlock it in memory.',
      'PASSWORD_REQUIRED',
    );
  }
  return new IngestionError(
    "Couldn't read this PDF — the file may be corrupt or not a real PDF.",
  );
}

export async function extractText(
  data: Uint8Array,
  options?: { password?: string },
): Promise<PdfDocumentText> {
  const loadingTask = pdfjs.getDocument({
    data: data.slice(),
    ...(options?.password ? { password: options.password } : {}),
    standardFontDataUrl: STANDARD_FONT_DATA_URL,
    cMapUrl: CMAP_URL,
    cMapPacked: true,
  });

  try {
    let pdf;
    try {
      pdf = await loadingTask.promise;
    } catch (error) {
      const classified = classifyPdfError(error);
      if (!classified.code) {
        console.error('[ingest] getDocument failed:', error);
      }
      throw classified;
    }

    const totalPages = pdf.numPages;
    const pageCharCounts: number[] = [];
    const pages: PdfPage[] = [];

    try {
      for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
        const page = await pdf.getPage(pageNum);
        const { width, height } = page.getViewport({ scale: 1 });
        const content = await page.getTextContent();

        const items: PositionedItem[] = [];
        for (const item of content.items) {
          if ('str' in item && typeof item.str === 'string' && item.str.trim()) {
            items.push(
              ...splitAtWideSpaces({
                str: item.str,
                x: item.transform[4],
                y: item.transform[5],
                width: item.width,
                height: item.height || Math.abs(item.transform[3]) || 8,
              }),
            );
          }
        }

        const lines = groupIntoLines(items, height);
        pages.push({ width, height, lines });
        pageCharCounts.push(
          lines.reduce((n, l) => n + l.items.reduce((m, i) => m + i.str.replace(/\s+/g, '').length, 0), 0),
        );
      }
    } catch (error) {
      if (error instanceof IngestionError) throw error;
      console.error('[ingest] page processing failed:', error);
      throw classifyPdfError(error);
    }

    if (pageCharCounts.reduce((a, b) => a + b, 0) < MIN_TEXT_CHARS) {
      throw new IngestionError(
        "This looks like a scanned document — image-based statements aren't supported yet.",
      );
    }

    return { pages, totalPages, pageCharCounts };
  } finally {
    await loadingTask.destroy().catch(() => {});
  }
}
