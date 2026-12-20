import { clearExpiredRawText } from '@/lib/cleanup-expired';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Daily job (vercel.json "crons"): clear statement text past its 14 days.
 * Vercel calls it with `Authorization: Bearer $CRON_SECRET`; anything else
 * is refused, and with no secret configured the route stays shut.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return Response.json({ error: 'Unauthorized.' }, { status: 401 });
  }
  const cleared = await clearExpiredRawText();
  console.log(`[cron] cleared raw text on ${cleared} expired statement(s)`);
  return Response.json({ ok: true, cleared });
}
