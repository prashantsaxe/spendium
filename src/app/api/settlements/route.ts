import { and, eq, inArray } from 'drizzle-orm';
import { db } from '@/db';
import { settlements, transactions } from '@/db/schema';
import { auth } from '@/lib/auth';
import { parseSettlementCreate, settlementProblem } from '@/lib/settlement-request';

export const runtime = 'nodejs';

/**
 * Group money that passed through the user (Dad's ₹1,000 in, the pharmacy
 * and cab payments out) so it counts as neither spending nor income. Returns
 * the settlement and the rows it now holds.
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
  const parsed = parseSettlementCreate(body);
  if (!parsed.ok) {
    return Response.json({ error: parsed.error }, { status: 400 });
  }
  const userId = session.user.id;

  const result = await db.transaction(async (tx) => {
    const rows = await tx
      .select({ id: transactions.id, type: transactions.type, settlementId: transactions.settlementId })
      .from(transactions)
      .where(and(inArray(transactions.id, parsed.ids), eq(transactions.userId, userId)));
    const problem = settlementProblem(rows, parsed.ids.length);
    if (problem) return { error: problem };

    const [settlement] = await tx
      .insert(settlements)
      .values({ id: crypto.randomUUID(), userId, note: parsed.note })
      .returning();
    const changed = await tx
      .update(transactions)
      .set({ settlementId: settlement!.id })
      .where(and(inArray(transactions.id, parsed.ids), eq(transactions.userId, userId)))
      .returning();
    return { settlement, transactions: changed };
  });

  if ('error' in result) {
    return Response.json({ error: result.error }, { status: 400 });
  }
  return Response.json(result);
}
