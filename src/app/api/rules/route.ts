import { and, eq, inArray } from 'drizzle-orm';
import { db } from '@/db';
import { rules, transactions } from '@/db/schema';
import { planRuleChange } from '@/lib/agent-plan';
import { auth } from '@/lib/auth';
import { parseRuleRequest, rowsMatchingPattern } from '@/lib/rule-request';

export const runtime = 'nodejs';

/**
 * Save "this vendor is always this category" from the Review screen, and
 * apply it to the rows already here. The rule change is planned by the same
 * `planRuleChange` the copilot's create_rule tool uses (insert, or record an
 * alternate on an existing rule; never overwrite). The rule write and the row
 * updates commit together.
 *
 * Returns { action, rule, transactions } where `transactions` are the rows
 * that changed, so the client can write them into the store and offer Undo.
 */
export async function POST(req: Request) {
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
  const parsed = parseRuleRequest(body);
  if (!parsed.ok) {
    return Response.json({ error: parsed.error }, { status: 400 });
  }
  const userId = session.user.id;

  const result = await db.transaction(async (tx) => {
    const existing = await tx.select().from(rules).where(eq(rules.userId, userId));
    const plan = planRuleChange(existing, parsed.vendorPattern, parsed.category, parsed.direction);

    let ruleId: string | null =
      existing.find(
        (r) => r.vendorPattern === plan.vendorPattern && r.direction === parsed.direction,
      )?.id ?? null;
    if (plan.action === 'insert') {
      ruleId = crypto.randomUUID();
      await tx.insert(rules).values({
        id: ruleId,
        userId,
        vendorPattern: plan.vendorPattern,
        category: plan.category,
        direction: parsed.direction,
        mode: parsed.mode,
      });
    } else if (plan.action === 'append-alternate') {
      const current = existing.find((r) => r.id === plan.ruleId);
      await tx
        .update(rules)
        .set({ alternates: [...(current?.alternates ?? []), plan.newAlternate] })
        .where(and(eq(rules.id, plan.ruleId), eq(rules.userId, userId)));
    }

    // An "always ask" rule only shapes future uploads: rows already sorted stay.
    const owned =
      parsed.mode === 'ask'
        ? []
        : await tx
            .select({ id: transactions.id, particulars: transactions.particulars, type: transactions.type })
            .from(transactions)
            .where(eq(transactions.userId, userId));
    const ids = rowsMatchingPattern(owned, plan.vendorPattern, parsed.direction).map((row) => row.id);

    const changed =
      ids.length === 0
        ? []
        : await tx
            .update(transactions)
            .set({ category: parsed.category, isClarificationNeeded: false })
            .where(and(inArray(transactions.id, ids), eq(transactions.userId, userId)))
            .returning();

    const [rule] = ruleId
      ? await tx.select().from(rules).where(eq(rules.id, ruleId))
      : [];
    return { action: plan.action, rule: rule ?? null, transactions: changed };
  });

  return Response.json(result);
}
