import { and, eq, inArray } from 'drizzle-orm';
import { db } from '@/db';
import { settlements, transactions } from '@/db/schema';
import { auth } from '@/lib/auth';
import { parseSettlementUpdate, settlementProblem } from '@/lib/settlement-request';

export const runtime = 'nodejs';

/** Add payments to a settlement or take them out (partial covers change). */
export async function PATCH(req: Request, ctx: RouteContext<'/api/settlements/[id]'>) {
  const session = await auth.api.getSession({ headers: req.headers });
  if (!session) {
    return Response.json({ error: 'Not signed in.' }, { status: 401 });
  }
  const { id } = await ctx.params;
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }
  const parsed = parseSettlementUpdate(body);
  if (!parsed.ok) {
    return Response.json({ error: parsed.error }, { status: 400 });
  }
  const userId = session.user.id;

  const result = await db.transaction(async (tx) => {
    const [settlement] = await tx
      .select()
      .from(settlements)
      .where(and(eq(settlements.id, id), eq(settlements.userId, userId)));
    if (!settlement) return { status: 404, error: 'Settlement not found.' };

    const current = await tx
      .select({ id: transactions.id, type: transactions.type, settlementId: transactions.settlementId })
      .from(transactions)
      .where(and(eq(transactions.settlementId, id), eq(transactions.userId, userId)));
    const adding =
      parsed.addIds.length === 0
        ? []
        : await tx
            .select({ id: transactions.id, type: transactions.type, settlementId: transactions.settlementId })
            .from(transactions)
            .where(and(inArray(transactions.id, parsed.addIds), eq(transactions.userId, userId)));
    if (adding.length !== parsed.addIds.length) {
      return { status: 400, error: 'Some of these payments were not found.' };
    }
    const removing = new Set(parsed.removeIds);
    const next = [...current.filter((r) => !removing.has(r.id)), ...adding];
    const problem = settlementProblem(next, next.length, id);
    if (problem) return { status: 400, error: problem };

    const changed = [];
    if (parsed.removeIds.length > 0) {
      changed.push(
        ...(await tx
          .update(transactions)
          .set({ settlementId: null })
          .where(
            and(
              inArray(transactions.id, parsed.removeIds),
              eq(transactions.settlementId, id),
              eq(transactions.userId, userId),
            ),
          )
          .returning()),
      );
    }
    if (parsed.addIds.length > 0) {
      changed.push(
        ...(await tx
          .update(transactions)
          .set({ settlementId: id })
          .where(and(inArray(transactions.id, parsed.addIds), eq(transactions.userId, userId)))
          .returning()),
      );
    }
    const [updated] =
      parsed.note !== undefined
        ? await tx.update(settlements).set({ note: parsed.note }).where(eq(settlements.id, id)).returning()
        : [settlement];
    return { settlement: updated, transactions: changed };
  });

  if ('error' in result) {
    return Response.json({ error: result.error }, { status: result.status });
  }
  return Response.json(result);
}

/** Dissolve a settlement: its payments count as ordinary ones again. */
export async function DELETE(req: Request, ctx: RouteContext<'/api/settlements/[id]'>) {
  const session = await auth.api.getSession({ headers: req.headers });
  if (!session) {
    return Response.json({ error: 'Not signed in.' }, { status: 401 });
  }
  const { id } = await ctx.params;
  const userId = session.user.id;
  const result = await db.transaction(async (tx) => {
    const released = await tx
      .update(transactions)
      .set({ settlementId: null })
      .where(and(eq(transactions.settlementId, id), eq(transactions.userId, userId)))
      .returning();
    const [removed] = await tx
      .delete(settlements)
      .where(and(eq(settlements.id, id), eq(settlements.userId, userId)))
      .returning({ id: settlements.id });
    return removed ? { id: removed.id, transactions: released } : null;
  });
  if (!result) {
    return Response.json({ error: 'Settlement not found.' }, { status: 404 });
  }
  return Response.json(result);
}
