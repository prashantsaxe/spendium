import type { Transaction } from '@/db/schema';
import type { CategoryType } from './categories';

/**
 * What a mutation actually changed, computed by comparing the store before
 * and after. Drives the copilot's "what changed" receipt, the brass row
 * highlight, and Undo. Pure; no network.
 */
type Tracked = Pick<Transaction, 'category' | 'isClarificationNeeded' | 'userNotes' | 'tags'> & {
  settlementId: string | null;
};

export interface RowChange {
  id: string;
  before: Tracked;
  after: Tracked;
}

const tracked = (row: Transaction): Tracked => ({
  category: row.category,
  isClarificationNeeded: row.isClarificationNeeded,
  userNotes: row.userNotes ?? null,
  tags: row.tags,
  settlementId: row.settlementId ?? null,
});

const sameTags = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((tag, i) => tag === b[i]);

export function diffTransactions(
  before: readonly Transaction[],
  after: readonly Transaction[],
): RowChange[] {
  const prev = new Map(before.map((row) => [row.id, row]));
  const changes: RowChange[] = [];
  for (const row of after) {
    const old = prev.get(row.id);
    if (!old) continue;
    if (
      old.category !== row.category ||
      old.isClarificationNeeded !== row.isClarificationNeeded ||
      (old.userNotes ?? null) !== (row.userNotes ?? null) ||
      !sameTags(old.tags, row.tags) ||
      (old.settlementId ?? null) !== (row.settlementId ?? null)
    ) {
      changes.push({ id: row.id, before: tracked(old), after: tracked(row) });
    }
  }
  return changes;
}

export interface ChangeSummary {
  rows: number;
  /** Rows whose category moved, grouped by the category they moved to. */
  movedTo: { category: CategoryType | null; count: number }[];
  /** Rows only flagged / unflagged (category unchanged). */
  flagged: number;
  reviewed: number;
  /** Rows whose notes or tags changed (category and flag unchanged). */
  annotated: number;
  /** Rows put into a settlement / taken out of one. */
  settled: number;
  unsettled: number;
}

const fieldsChanged = ({ before, after }: RowChange) =>
  before.category !== after.category ||
  before.isClarificationNeeded !== after.isClarificationNeeded ||
  before.userNotes !== after.userNotes ||
  !sameTags(before.tags, after.tags);

export function summarizeChanges(changes: readonly RowChange[]): ChangeSummary {
  const moved = new Map<CategoryType | null, number>();
  let flagged = 0;
  let reviewed = 0;
  let annotated = 0;
  let settled = 0;
  let unsettled = 0;
  for (const change of changes) {
    if (change.before.settlementId !== change.after.settlementId) {
      if (change.after.settlementId) settled += 1;
      else unsettled += 1;
    }
    if (!fieldsChanged(change)) continue;
    if (change.before.category !== change.after.category) {
      moved.set(change.after.category, (moved.get(change.after.category) ?? 0) + 1);
    } else if (change.before.isClarificationNeeded !== change.after.isClarificationNeeded) {
      if (change.after.isClarificationNeeded) flagged += 1;
      else reviewed += 1;
    } else {
      annotated += 1;
    }
  }
  return {
    rows: changes.length,
    movedTo: [...moved.entries()]
      .map(([category, count]) => ({ category, count }))
      .sort((a, b) => b.count - a.count),
    flagged,
    reviewed,
    annotated,
    settled,
    unsettled,
  };
}

/** Restores fields through PATCH /api/transactions. */
export interface FieldUndo {
  kind?: undefined;
  ids: string[];
  category?: CategoryType;
  isClarificationNeeded: boolean;
  userNotes: string | null;
  tags: string[];
}

/** Takes rows back out of a settlement (all of it, when it was new). */
export interface UnsettleUndo {
  kind: 'unsettle';
  settlementId: string;
  ids: string[];
  /** Every row in it came from outside: the settlement itself was new. */
  dissolve: boolean;
}

/** Puts rows back into the settlement they left (or a new one if it's gone). */
export interface ResettleUndo {
  kind: 'resettle';
  settlementId: string;
  ids: string[];
}

export type UndoRequest = FieldUndo | UnsettleUndo | ResettleUndo;

/**
 * PATCH bodies that restore the "before" state. Rows with identical previous
 * state share one request. Rows whose previous category was null can't be
 * restored to null through the API, so their category is left as is.
 */
export function undoRequests(changes: readonly RowChange[]): UndoRequest[] {
  const groups = new Map<string, FieldUndo>();
  for (const { id, before } of changes.filter(fieldsChanged)) {
    const key = JSON.stringify([before.category, before.isClarificationNeeded, before.userNotes, before.tags]);
    const group = groups.get(key);
    if (group) {
      group.ids.push(id);
    } else {
      groups.set(key, {
        ids: [id],
        ...(before.category !== null ? { category: before.category } : {}),
        isClarificationNeeded: before.isClarificationNeeded,
        userNotes: before.userNotes ?? null,
        tags: [...before.tags],
      });
    }
  }
  const joined = new Map<string, RowChange[]>();
  const left = new Map<string, string[]>();
  for (const change of changes) {
    const { before, after } = change;
    if (before.settlementId === after.settlementId) continue;
    if (after.settlementId) joined.set(after.settlementId, [...(joined.get(after.settlementId) ?? []), change]);
    if (before.settlementId) left.set(before.settlementId, [...(left.get(before.settlementId) ?? []), change.id]);
  }
  const settlementUndos: UndoRequest[] = [];
  for (const [settlementId, rows] of joined) {
    settlementUndos.push({
      kind: 'unsettle',
      settlementId,
      ids: rows.map((r) => r.id),
      dissolve: rows.every((r) => r.before.settlementId === null),
    });
  }
  for (const [settlementId, ids] of left) settlementUndos.push({ kind: 'resettle', settlementId, ids });
  return [...settlementUndos, ...groups.values()];
}
