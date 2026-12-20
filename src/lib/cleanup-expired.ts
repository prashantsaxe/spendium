import { and, isNotNull, lt } from 'drizzle-orm';
import { db } from '@/db';
import { statements } from '@/db/schema';

/**
 * Clears the stored statement text once its 14-day lifetime has passed
 * (the privacy promise made at upload). Rows and totals are untouched.
 * Returns how many statements were cleared.
 */
export async function clearExpiredRawText(now = new Date()): Promise<number> {
  const result = await db
    .update(statements)
    .set({ rawText: null })
    .where(and(isNotNull(statements.rawText), lt(statements.rawTextExpiresAt, now)));
  return result.rowCount ?? 0;
}
