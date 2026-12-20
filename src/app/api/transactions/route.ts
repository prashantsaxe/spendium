import { and, eq, inArray } from 'drizzle-orm';
import { db } from '@/db';
import { statements, transactions } from '@/db/schema';
import { auth } from '@/lib/auth';
import { parseTransactionDelete } from '@/lib/transaction-delete';
import { parseTransactionPatch } from '@/lib/transaction-patch';

export const runtime = 'nodejs';

/** Inline and bulk edits from the transactions table (category, notes,
 * tags, review flag). Validation and the category-clears-flag rule live in
 * `lib/transaction-patch`. */
export async function PATCH(req: Request) {
  const session = await auth.api.getSession({ headers: req.headers });
  if (!session) {
    return Response.json({ error: 'Not signed in.' }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }
  const parsed = parseTransactionPatch(body);
  if (!parsed.ok) {
    return Response.json({ error: parsed.error }, { status: 400 });
  }

  const rows = await db
    .update(transactions)
    .set(parsed.update)
    .where(
      and(
        inArray(transactions.id, parsed.ids),
        eq(transactions.userId, session.user.id),
      ),
    )
    .returning();

  if (rows.length === 0) {
    return Response.json({ error: 'Transaction not found.' }, { status: 404 });
  }
  return Response.json(
    parsed.legacy
      ? { transaction: rows[0], transactions: rows }
      : { transactions: rows },
  );
}

/**
 * Delete rows (`{ id }` / `{ ids }`) or one whole upload (`{ statementId }`:
 * the statement record goes too, and its rows with it by cascade). Always
 * scoped to the signed-in user; returns the ids actually deleted.
 */
export async function DELETE(req: Request) {
  const session = await auth.api.getSession({ headers: req.headers });
  if (!session) {
    return Response.json({ error: 'Not signed in.' }, { status: 401 });
  }
  const userId = session.user.id;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }
  const parsed = parseTransactionDelete(body);
  if (!parsed.ok) {
    return Response.json({ error: parsed.error }, { status: 400 });
  }

  if (parsed.kind === 'statement') {
    const deleted = await db.transaction(async (tx) => {
      const rows = await tx
        .select({ id: transactions.id })
        .from(transactions)
        .where(and(eq(transactions.statementId, parsed.statementId), eq(transactions.userId, userId)));
      const [statement] = await tx
        .delete(statements)
        .where(and(eq(statements.id, parsed.statementId), eq(statements.userId, userId)))
        .returning({ id: statements.id });
      return statement ? rows.map((r) => r.id) : null;
    });
    if (deleted === null) {
      return Response.json({ error: 'Upload not found.' }, { status: 404 });
    }
    return Response.json({ ok: true, deleted });
  }

  const deleted: string[] = [];
  await db.transaction(async (tx) => {
    // Chunked to stay well inside Postgres' bind-parameter limit.
    for (let i = 0; i < parsed.ids.length; i += 1000) {
      const rows = await tx
        .delete(transactions)
        .where(and(inArray(transactions.id, parsed.ids.slice(i, i + 1000)), eq(transactions.userId, userId)))
        .returning({ id: transactions.id });
      deleted.push(...rows.map((r) => r.id));
    }
  });
  if (deleted.length === 0) {
    return Response.json({ error: 'Transaction not found.' }, { status: 404 });
  }
  return Response.json({ ok: true, deleted, id: deleted[0] });
}
