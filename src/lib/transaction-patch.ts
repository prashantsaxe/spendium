import { z } from 'zod';
import { CATEGORIES, type CategoryType } from './categories';

/**
 * PATCH /api/transactions payload. Pure (no I/O) so it is unit-tested
 * directly; the route only authenticates, parses with this, and runs one
 * UPDATE scoped to the session user.
 *
 * - `ids` updates many rows at once (bulk categorise). The legacy single-row
 *   `{ id, category }` shape is still accepted and normalised to `ids`.
 * - Setting `category` IS the review, so it clears `isClarificationNeeded`,
 *   unless the flag is sent explicitly (Undo restores the previous flag).
 */
const categoryEnum = z.enum(CATEGORIES as [CategoryType, ...CategoryType[]]);
const idSchema = z.string().min(1).max(64);

const patchSchema = z
  .object({
    id: idSchema.optional(),
    ids: z.array(idSchema).min(1).max(500).optional(),
    category: categoryEnum.optional(),
    userNotes: z.string().trim().max(500).nullable().optional(),
    tags: z.array(z.string().trim().min(1).max(32)).max(12).optional(),
    isClarificationNeeded: z.boolean().optional(),
  })
  .strict()
  .refine((body) => (body.id === undefined) !== (body.ids === undefined), {
    message: 'Send either id or ids.',
  })
  .refine(
    (body) =>
      body.category !== undefined ||
      body.userNotes !== undefined ||
      body.tags !== undefined ||
      body.isClarificationNeeded !== undefined,
    { message: 'Nothing to update.' },
  );

export interface TransactionUpdate {
  category?: CategoryType;
  userNotes?: string | null;
  tags?: string[];
  isClarificationNeeded?: boolean;
}

export type ParsedPatch =
  | { ok: true; ids: string[]; legacy: boolean; update: TransactionUpdate }
  | { ok: false; error: string };

export function parseTransactionPatch(body: unknown): ParsedPatch {
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return { ok: false, error: 'Invalid update payload.' };
  }
  const data = parsed.data;
  const ids = [...new Set(data.ids ?? [data.id!])];
  const update: TransactionUpdate = {};
  if (data.category !== undefined) {
    update.category = data.category;
    update.isClarificationNeeded = false;
  }
  if (data.isClarificationNeeded !== undefined) {
    update.isClarificationNeeded = data.isClarificationNeeded;
  }
  if (data.userNotes !== undefined) {
    update.userNotes = data.userNotes === '' ? null : data.userNotes;
  }
  if (data.tags !== undefined) {
    // Keep the user's (or categoriser's) casing; drop case-insensitive dupes.
    const seen = new Set<string>();
    update.tags = data.tags.filter((tag) => {
      const key = tag.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }
  return { ok: true, ids, legacy: data.id !== undefined, update };
}
