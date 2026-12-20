import { z } from 'zod';

/**
 * Settlement payloads (POST /api/settlements, PATCH /api/settlements/[id]).
 * Pure, so it is unit-tested directly; the routes authenticate, parse with
 * this, check row ownership, and run the writes in one transaction.
 */
const idSchema = z.string().min(1).max(64);
const ids = z.array(idSchema).min(1).max(100);

const createSchema = z
  .object({ ids: ids.min(2), note: z.string().trim().max(200).nullish() })
  .strict();

const updateSchema = z
  .object({ addIds: ids.optional(), removeIds: ids.optional(), note: z.string().trim().max(200).nullish() })
  .strict()
  .refine((b) => b.addIds || b.removeIds || b.note !== undefined, 'Nothing to update.');

export type ParsedSettlementCreate =
  | { ok: true; ids: string[]; note: string | null }
  | { ok: false; error: string };

export function parseSettlementCreate(body: unknown): ParsedSettlementCreate {
  const parsed = createSchema.safeParse(body);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid settlement.' };
  }
  return { ok: true, ids: [...new Set(parsed.data.ids)], note: parsed.data.note || null };
}

export type ParsedSettlementUpdate =
  | { ok: true; addIds: string[]; removeIds: string[]; note?: string | null }
  | { ok: false; error: string };

export function parseSettlementUpdate(body: unknown): ParsedSettlementUpdate {
  const parsed = updateSchema.safeParse(body);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid update.' };
  }
  const { addIds = [], removeIds = [], note } = parsed.data;
  return {
    ok: true,
    addIds: [...new Set(addIds)],
    removeIds: [...new Set(removeIds)],
    ...(note !== undefined && { note: note || null }),
  };
}

/** Why these rows can't form a settlement, or null when they can. */
export function settlementProblem(
  rows: readonly { type: string; settlementId: string | null }[],
  requested: number,
  ownSettlementId: string | null = null,
): string | null {
  if (rows.length !== requested) return 'Some of these payments were not found.';
  if (rows.some((r) => r.settlementId && r.settlementId !== ownSettlementId)) {
    return 'A payment is already part of another settlement.';
  }
  if (!rows.some((r) => r.type === 'credit') || !rows.some((r) => r.type === 'debit')) {
    return 'A settlement needs money in and money out.';
  }
  return null;
}
