import type { Transaction } from '@/db/schema';

/**
 * Largest statement accepted. Vercel refuses request bodies over 4.5 MB
 * before the route runs, so the limit sits just under that; text-based
 * statements are almost always well below 1 MB.
 */
export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
export const MAX_UPLOAD_LABEL = '4 MB';

export interface UploadResult {
  id: string;
  uploadedAt: string;
  rawTextExpiresAt: string;
  totalPages: number;
  /** Sanitised text, for the "what we read" disclosure. */
  text: string;
  transactions: Transaction[];
  /** Deduplication summary for overlapping monthly statements. */
  dedup?: {
    insertedCount: number;
    skippedDuplicates: number;
  };
  /** How well the table checked out against its own balances and totals. */
  parseWarnings?: ParseWarnings;
}

export interface ParseWarnings {
  /** Rows whose balance doesn't follow from the row before; flagged for review. */
  unbalancedRows: number;
  /** Rows with no readable amount; left out. */
  unreadRows: number;
  /** Every row adds up and any printed totals match. */
  totalsMatch: boolean;
}

/** One sentence about a statement that didn't fully check out, or null when it did. */
export function parseWarningText(w: ParseWarnings | undefined): string | null {
  if (!w || w.totalsMatch) return null;
  const parts: string[] = [];
  if (w.unbalancedRows > 0) {
    parts.push(
      `${w.unbalancedRows} ${w.unbalancedRows === 1 ? 'row doesn’t' : 'rows don’t'} add up against the statement’s balance and ${w.unbalancedRows === 1 ? 'is' : 'are'} flagged for review`,
    );
  }
  if (w.unreadRows > 0) {
    parts.push(`${w.unreadRows} ${w.unreadRows === 1 ? 'row' : 'rows'} couldn’t be read and ${w.unreadRows === 1 ? 'was' : 'were'} left out`);
  }
  if (parts.length === 0) return 'The totals don’t match what the statement prints. Check the rows before relying on them.';
  const sentence = parts.join('; ');
  return `${sentence[0].toUpperCase()}${sentence.slice(1)}.`;
}

export type UploadErrorCode = 'PASSWORD_REQUIRED' | 'INCORRECT_PASSWORD';

/** One line of POST /api/upload in NDJSON mode (see the route). */
export type UploadEvent =
  | { stage: 'reading' }
  | { stage: 'matching'; total: number }
  | { stage: 'categorizing'; total: number; matched: number }
  | { stage: 'saving'; total: number }
  | { stage: 'done'; result: UploadResult }
  | { stage: 'error'; status: number; error: string; code?: UploadErrorCode };

export class UploadError extends Error {
  constructor(
    message: string,
    readonly status: number,
    /** The stage that was running when it failed, if streaming had started. */
    readonly stage: UploadEvent['stage'] | null,
    readonly code?: UploadErrorCode,
  ) {
    super(message);
  }
}

/**
 * Split a growing NDJSON buffer into complete events plus the unfinished
 * tail. Pure, so chunk boundaries landing mid-line are unit-tested.
 */
export function splitNdjson(buffer: string): { events: UploadEvent[]; rest: string } {
  const lines = buffer.split('\n');
  const rest = lines.pop() ?? '';
  const events: UploadEvent[] = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      events.push(JSON.parse(trimmed) as UploadEvent);
    } catch {
      // A malformed line is skipped; the stream's done/error line decides.
    }
  }
  return { events, rest };
}

/** Words for failures, keyed by what the user can do about them. */
export function uploadErrorMessage(status: number, serverMessage: string): string {
  if (status === 502) {
    return 'No categoriser could answer just now. Your statement wasn’t saved, so it’s safe to try again in a minute.';
  }
  if (status === 401) return 'You’ve been signed out. Sign in again to upload.';
  if (status >= 500) return 'Something broke on our side. Your statement wasn’t saved.';
  return serverMessage;
}

export async function uploadStatement(
  file: File,
  onStage: (event: Exclude<UploadEvent, { stage: 'done' | 'error' }>) => void,
  options?: { password?: string },
): Promise<UploadResult> {
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new UploadError(
      `That file is over ${MAX_UPLOAD_LABEL}. Text-based statements are usually well under 1 MB, so this may be a scanned copy.`,
      413,
      null,
    );
  }
  const body = new FormData();
  body.append('file', file);
  if (options?.password) {
    body.append('password', options.password);
  }
  const res = await fetch('/api/upload', {
    method: 'POST',
    body,
    headers: { accept: 'application/x-ndjson' },
  });
  if (!res.ok || !res.body) {
    const json = await res.json().catch(() => null);
    throw new UploadError(
      uploadErrorMessage(res.status, json?.error ?? 'Upload failed.'),
      res.status,
      null,
      json?.code,
    );
  }

  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  let last: UploadEvent['stage'] | null = null;
  for (;;) {
    const { value, done } = await reader.read();
    if (value) buffer += value;
    const { events, rest } = splitNdjson(done ? `${buffer}\n` : buffer);
    buffer = rest;
    for (const event of events) {
      if (event.stage === 'done') return event.result;
      if (event.stage === 'error') {
        throw new UploadError(
          uploadErrorMessage(event.status, event.error),
          event.status,
          last,
          event.code,
        );
      }
      last = event.stage;
      onStage(event);
    }
    if (done) break;
  }
  throw new UploadError('The upload stopped before it finished. Try again.', 0, last);
}
