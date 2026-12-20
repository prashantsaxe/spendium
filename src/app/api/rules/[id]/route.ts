import { and, eq, inArray } from 'drizzle-orm';
import { db } from '@/db';
import { rules, transactions } from '@/db/schema';
import { auth } from '@/lib/auth';
import { parseRuleUpdate, rowsMatchingPattern } from '@/lib/rule-request';

export const runtime = 'nodejs';

/**
 * Change a rule's category. The user's choice settles any conflict, so the
 * recorded alternates are cleared, and the rule is re-applied to the
 * payments it matches (category set, review flag cleared), committed
 * together. Returns { rule, transactions } with the rows that changed.
 */
export async function PATCH(req: Request, ctx: RouteContext<'/api/rules/[id]'>) {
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
  const parsed = parseRuleUpdate(body);
  if (!parsed.ok) {
    return Response.json({ error: parsed.error }, { status: 400 });
  }
  const userId = session.user.id;

  const result = await db.transaction(async (tx) => {
    const [rule] = await tx
      .update(rules)
      .set({
        ...(parsed.category && { category: parsed.category, alternates: [] }),
        ...(parsed.direction && { direction: parsed.direction }),
        ...(parsed.mode && { mode: parsed.mode }),
      })
      .where(and(eq(rules.id, id), eq(rules.userId, userId)))
      .returning();
    if (!rule) return null;

    // A new category is applied to the rows the rule covers, unless the rule
    // only asks (then the user decides row by row).
    const apply = parsed.category && rule.mode === 'categorize';
    const owned = apply
      ? await tx
          .select({ id: transactions.id, particulars: transactions.particulars, type: transactions.type })
          .from(transactions)
          .where(eq(transactions.userId, userId))
      : [];
    const ids = rowsMatchingPattern(owned, rule.vendorPattern, rule.direction).map((row) => row.id);
    const changed =
      ids.length === 0
        ? []
        : await tx
            .update(transactions)
            .set({ category: rule.category, isClarificationNeeded: false })
            .where(and(inArray(transactions.id, ids), eq(transactions.userId, userId)))
            .returning();
    return { rule, transactions: changed };
  });

  if (!result) {
    return Response.json({ error: 'Rule not found.' }, { status: 404 });
  }
  return Response.json(result);
}

/** Remove a rule. Payments keep their current categories; only future
 * uploads stop applying it. */
export async function DELETE(req: Request, ctx: RouteContext<'/api/rules/[id]'>) {
  const session = await auth.api.getSession({ headers: req.headers });
  if (!session) {
    return Response.json({ error: 'Not signed in.' }, { status: 401 });
  }
  const { id } = await ctx.params;
  const [removed] = await db
    .delete(rules)
    .where(and(eq(rules.id, id), eq(rules.userId, session.user.id)))
    .returning({ id: rules.id });
  if (!removed) {
    return Response.json({ error: 'Rule not found.' }, { status: 404 });
  }
  return Response.json({ id: removed.id });
}
