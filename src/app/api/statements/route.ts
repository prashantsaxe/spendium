import { count, desc, eq, max, min } from 'drizzle-orm';
import { db } from '@/db';
import { statements, transactions } from '@/db/schema';
import { auth } from '@/lib/auth';

export const runtime = 'nodejs';

export interface UploadSummary {
  id: string;
  uploadedAt: string;
  rows: number;
  firstDate: string | null;
  lastDate: string | null;
}

/** The signed-in user's uploads, newest first, with row counts and date span. */
export async function GET(req: Request) {
  const session = await auth.api.getSession({ headers: req.headers });
  if (!session) {
    return Response.json({ error: 'Not signed in.' }, { status: 401 });
  }
  const rows = await db
    .select({
      id: statements.id,
      uploadedAt: statements.uploadedAt,
      rows: count(transactions.id),
      firstDate: min(transactions.date),
      lastDate: max(transactions.date),
    })
    .from(statements)
    .leftJoin(transactions, eq(transactions.statementId, statements.id))
    .where(eq(statements.userId, session.user.id))
    .groupBy(statements.id)
    .orderBy(desc(statements.uploadedAt));
  return Response.json({ uploads: rows });
}
