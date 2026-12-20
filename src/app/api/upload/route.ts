import { db } from '@/db';
import { rules, statements, transactions, type Transaction } from '@/db/schema';
import { auth } from '@/lib/auth';
import { categorizeTransactions, fillDailyExpenses } from '@/lib/llm-categorize';
import { matchRules } from '@/lib/match-rules';
import { parseStatement, StatementLayoutError } from '@/lib/parse-statement';
import { extractText, IngestionError, RAW_TEXT_TTL_DAYS } from '@/lib/pdf-extract';
import { MAX_UPLOAD_BYTES, MAX_UPLOAD_LABEL } from '@/lib/upload-client';
import { and, eq } from 'drizzle-orm';
import { computeFileHash, computeTransactionFingerprints } from '@/lib/dedup';
import {
  defaultRateLimitStore,
  rateLimitResponse,
  UPLOAD_RATE_LIMIT,
} from '@/lib/rate-limit';

export const runtime = 'nodejs';
export const maxDuration = 60;


/**
 * The stages a client can show while an upload runs (NDJSON mode). Counts
 * ride along where they're known, so the UI can say "41 matched your rules".
 */
export type UploadStage =
  | { stage: 'reading' }
  | { stage: 'matching'; total: number }
  | { stage: 'categorizing'; total: number; matched: number }
  | { stage: 'saving'; total: number };

const MAX_PDF_PASSWORD_LENGTH = 256;

class UploadFailure extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: 'PASSWORD_REQUIRED' | 'INCORRECT_PASSWORD',
  ) {
    super(message);
  }
}

/**
 * POST a statement PDF. Default response: one JSON body (unchanged contract).
 * With `Accept: application/x-ndjson` the same pipeline streams one JSON line
 * per stage, then `{ stage: 'done', result }` or `{ stage: 'error', status,
 * error, code? }`. The HTTP status is 200 once streaming starts; errors found
 * before that (auth, bad form, size, not a PDF) still return their status code.
 */
export async function POST(req: Request) {
  const session = await auth.api.getSession({ headers: req.headers });
  if (!session) {
    return Response.json({ error: 'Not signed in.' }, { status: 401 });
  }
  const limit = defaultRateLimitStore.consume(
    `upload:${session.user.id}`,
    UPLOAD_RATE_LIMIT.limit,
    UPLOAD_RATE_LIMIT.windowMs,
  );
  if (!limit.allowed) {
    return rateLimitResponse(
      limit,
      'Upload limit reached (10 statements per hour). Please try again later.',
    );
  }

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return Response.json({ error: 'Expected a file upload.' }, { status: 400 });
  }

  const file = form.get('file');
  if (!(file instanceof File)) {
    return Response.json({ error: 'No file provided.' }, { status: 400 });
  }
  if (file.size === 0) {
    return Response.json({ error: 'That file is empty.' }, { status: 400 });
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return Response.json(
      { error: `File is too large — statements should be under ${MAX_UPLOAD_LABEL}.` },
      { status: 413 },
    );
  }

  // Password is used strictly in memory for this request and never logged or stored.
  const rawPassword = form.get('password');
  let password: string | undefined;
  if (typeof rawPassword === 'string' && rawPassword.length > 0) {
    if (rawPassword.length > MAX_PDF_PASSWORD_LENGTH) {
      return Response.json({ error: 'Password is too long.' }, { status: 400 });
    }
    password = rawPassword;
  }

  /**  The upload lives only in memory for the lifetime of this request 
   *  it is never written to disk or any blob storage. */
  const bytes = new Uint8Array(await file.arrayBuffer());
  const head = Buffer.from(
    bytes.buffer,
    bytes.byteOffset,
    Math.min(bytes.byteLength, 1024),
  );
  if (!head.includes('%PDF-')) {
    return Response.json(
      { error: "That doesn't look like a PDF file." },
      { status: 400 },
    );
  }

  const userId = session.user.id;
  const streaming = (req.headers.get('accept') ?? '').includes('application/x-ndjson');

  if (!streaming) {
    try {
      return Response.json(await ingest(bytes, userId, () => {}, password));
    } catch (error) {
      const failure = asFailure(error);
      return Response.json(
        { error: failure.message, ...(failure.code ? { code: failure.code } : {}) },
        { status: failure.status },
      );
    }
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (line: object) => controller.enqueue(encoder.encode(`${JSON.stringify(line)}\n`));
      try {
        const result = await ingest(bytes, userId, send, password);
        send({ stage: 'done', result });
      } catch (error) {
        const failure = asFailure(error);
        send({
          stage: 'error',
          status: failure.status,
          error: failure.message,
          ...(failure.code ? { code: failure.code } : {}),
        });
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, {
    headers: {
      'content-type': 'application/x-ndjson; charset=utf-8',
      'cache-control': 'no-store',
    },
  });
}

function asFailure(error: unknown): UploadFailure {
  if (error instanceof UploadFailure) return error;
  console.error('[ingest] unexpected failure:', error);
  return new UploadFailure('Something went wrong while processing this statement.', 500);
}

/** `emit` reports each stage. */
async function ingest(
  bytes: Uint8Array,
  userId: string,
  emit: (stage: UploadStage) => void,
  password?: string,
) {
  emit({ stage: 'reading' });
  const fileHash = computeFileHash(bytes);
  const [duplicateStatement] = await db
    .select({ id: statements.id })
    .from(statements)
    .where(and(eq(statements.userId, userId), eq(statements.fileHash, fileHash)));
  if (duplicateStatement) {
    throw new UploadFailure(
      'This exact statement has already been uploaded.',
      409,
    );
  }

  let extraction;
  try {
    extraction = await extractText(bytes, { password });
  } catch (error) {
    if (error instanceof IngestionError) {
      throw new UploadFailure(error.message, 422, error.code);
    }
    console.error('[ingest] extraction failed:', error);
    throw new UploadFailure('Something went wrong while reading this PDF.', 500);
  }

  // Everything above the table's header row (name, address, account
  // number) is cut inside parseStatement; only `parsed.text`, the table
  // itself with identifiers masked, is kept.
  let parsed;
  try {
    parsed = parseStatement(extraction);
  } catch (error) {
    if (error instanceof StatementLayoutError) {
      console.warn(`[ingest] layout not recognised (pages=${extraction.totalPages})`);
      throw new UploadFailure(
        "We couldn't recognise this statement's layout. Spendium reads statements with a table of date, amount and balance columns.",
        422,
      );
    }
    console.error('[ingest] parse failed:', error);
    throw new UploadFailure("We couldn't find any transactions in this statement.", 422);
  }
  // Layout only (column labels, how rows wrap, counts): never row data.
  const d = parsed.diagnostics;
  console.log(
    `[ingest] pages=${extraction.totalPages} header(p${d.header.page})=[` +
      d.header.columns.map((c) => `${c.label}:${c.role}`).join(' | ') +
      `] wrap=${d.wrapMode}/${d.wrapModeFrom} order=${d.order} opening=${d.openingBalanceFrom} ` +
      `rows=${parsed.rows.length} cutAbove=${d.linesAboveHeader} skipped=${d.skippedLines} ` +
      `unbalanced=${d.unbalancedRows.length} rowIssues=${d.rowIssues.length} verified=${parsed.verified}`,
  );
  if (parsed.transactions.length === 0) {
    throw new UploadFailure("We couldn't find any transactions in this statement.", 422);
  }

  emit({ stage: 'matching', total: parsed.transactions.length });
  const userRules = await db
    .select()
    .from(rules)
    .where(eq(rules.userId, userId));
  const matched = matchRules(parsed.transactions, userRules);

  emit({
    stage: 'categorizing',
    total: matched.length,
    matched: matched.filter((t) => t.category !== null).length,
  });
  let categorized;
  try {
    categorized = await categorizeTransactions(matched, userRules);
  } catch (error) {
    console.error('[ingest] LLM categorization failed:', error);
    throw new UploadFailure('Automatic categorization failed. Please try again.', 502);
  }
  categorized = fillDailyExpenses(matched, categorized);
  if (categorized.some((t) => t.category === null)) {
    console.error('[ingest] categorization left null categories');
    throw new UploadFailure('Automatic categorization failed. Please try again.', 502);
  }
  // Rows that break the balance walk go to Review whatever their category.
  // matchRules and the categoriser keep row order, so indexes line up.
  categorized = categorized.map((t, i) =>
    parsed.transactions[i].isClarificationNeeded ? { ...t, isClarificationNeeded: true } : t,
  );

  emit({ stage: 'saving', total: categorized.length });
  const fingerprints = computeTransactionFingerprints(parsed.transactions);
  const saved = await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(statements)
      .values({
        id: crypto.randomUUID(),
        userId,
        fileHash,
        rawText: parsed.text,
        rawTextExpiresAt: new Date(
          Date.now() + RAW_TEXT_TTL_DAYS * 24 * 60 * 60 * 1000,
        ),
      })
      .returning();

    if (!row) {
      throw new UploadFailure('Failed to save the statement.', 500);
    }

    const inserted: Transaction[] =
      categorized.length === 0
        ? []
        : await tx
            .insert(transactions)
            .values(
              categorized.map((t, i) => ({
                id: crypto.randomUUID(),
                statementId: row.id,
                userId,
                date: t.date,
                particulars: t.particulars,
                amount: t.amount,
                type: t.type,
                category: t.category,
                tags: t.tags,
                isClarificationNeeded: t.isClarificationNeeded,
                userNotes: t.userNotes,
                fingerprint: fingerprints[i]!,
              })),
            )
            .onConflictDoNothing({
              target: [transactions.userId, transactions.fingerprint],
            })
            .returning();

    return { row, inserted };
  });

  const skippedDuplicates = categorized.length - saved.inserted.length;
  return {
    id: saved.row.id,
    uploadedAt: saved.row.uploadedAt,
    rawTextExpiresAt: saved.row.rawTextExpiresAt,
    totalPages: extraction.totalPages,
    text: parsed.text,
    transactions: saved.inserted,
    dedup: {
      insertedCount: saved.inserted.length,
      skippedDuplicates,
    },
    parseWarnings: {
      unbalancedRows: parsed.diagnostics.unbalancedRows.length,
      unreadRows: parsed.diagnostics.rowIssues.length,
      totalsMatch: parsed.verified,
    },
  };
}
