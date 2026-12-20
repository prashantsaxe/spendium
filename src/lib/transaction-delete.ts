/**
 * Validates DELETE /api/transactions bodies. Pure, so it's unit-tested.
 *
 *   { id }          one row (legacy shape)
 *   { ids: [...] }  one or many rows, including "everything" (the client
 *                   sends the ids it shows, so rows that arrive meanwhile
 *                   are never swept up)
 *   { statementId } one upload: its rows and its statement record
 */

/** Generous: a decade of statements. */
export const MAX_DELETE_IDS = 20000;

export type TransactionDelete =
  | { ok: true; kind: 'ids'; ids: string[] }
  | { ok: true; kind: 'statement'; statementId: string }
  | { ok: false; error: string };

const isId = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 64;

export function parseTransactionDelete(body: unknown): TransactionDelete {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'Invalid delete payload.' };
  }
  const b = body as Record<string, unknown>;
  const keys = Object.keys(b);
  if (keys.length !== 1) {
    return { ok: false, error: 'Send exactly one of id, ids or statementId.' };
  }

  if ('id' in b) {
    return isId(b.id) ? { ok: true, kind: 'ids', ids: [b.id] } : { ok: false, error: 'Invalid id.' };
  }
  if ('ids' in b) {
    if (!Array.isArray(b.ids) || b.ids.length === 0) return { ok: false, error: 'ids must be a non-empty list.' };
    if (b.ids.length > MAX_DELETE_IDS) return { ok: false, error: `At most ${MAX_DELETE_IDS} ids at once.` };
    if (!b.ids.every(isId)) return { ok: false, error: 'Invalid id in ids.' };
    return { ok: true, kind: 'ids', ids: [...new Set(b.ids)] };
  }
  if ('statementId' in b) {
    return isId(b.statementId)
      ? { ok: true, kind: 'statement', statementId: b.statementId }
      : { ok: false, error: 'Invalid statementId.' };
  }
  return { ok: false, error: 'Send exactly one of id, ids or statementId.' };
}
