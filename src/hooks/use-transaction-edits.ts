'use client';

import { useMutation } from '@tanstack/react-query';
import type { Transaction } from '@/db/schema';
import type { CategoryType } from '@/lib/categories';
import { diffTransactions, undoRequests, type FieldUndo, type UndoRequest } from '@/lib/change-diff';
import { notify } from '@/lib/toast';
import { useAppStore } from '@/store/use-app-store';

export interface EditBody {
  ids: string[];
  category?: CategoryType;
  userNotes?: string | null;
  tags?: string[];
  isClarificationNeeded?: boolean;
}

async function send(url: string, method: string, body?: unknown): Promise<Transaction[]> {
  const res = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    throw Object.assign(new Error(json?.error ?? 'Could not save the change.'), { status: res.status });
  }
  return (json as { transactions: Transaction[] }).transactions;
}

const patch = (body: EditBody | FieldUndo) => send('/api/transactions', 'PATCH', body);

/** One undo step against whichever endpoint owns that state. */
async function undoOne(request: UndoRequest): Promise<Transaction[]> {
  if (request.kind === 'unsettle') {
    const url = `/api/settlements/${request.settlementId}`;
    return request.dissolve
      ? send(url, 'DELETE')
      : send(url, 'PATCH', { removeIds: request.ids });
  }
  if (request.kind === 'resettle') {
    try {
      return await send(`/api/settlements/${request.settlementId}`, 'PATCH', { addIds: request.ids });
    } catch (error) {
      // Dissolved meanwhile: the rows go back together in a fresh settlement.
      if ((error as { status?: number }).status !== 404) throw error;
      return send('/api/settlements', 'POST', { ids: request.ids });
    }
  }
  return patch(request);
}

/** Writes server rows into the store and washes them brass. */
function land(rows: Transaction[]) {
  const store = useAppStore.getState();
  store.applyRows(rows);
  store.markChanged(rows.map((row) => row.id));
}

/** Restores rows to their state before an edit (one request per distinct
 * previous state). Exported for the copilot receipt's Undo too. */
export async function undoChanges(requests: UndoRequest[]): Promise<void> {
  // Settlement steps first and in order (a re-created settlement must exist
  // before anything else touches its rows); field restores can run together.
  const rows: Transaction[] = [];
  for (const request of requests.filter((r) => r.kind)) rows.push(...(await undoOne(request)));
  const fields = await Promise.all(requests.filter((r) => !r.kind).map(undoOne));
  land([...rows, ...fields.flat()]);
}

/** Group payments into a settlement (or change / dissolve one), landing the
 * rows in the store with an Undo toast. */
export async function settle(
  action:
    | { kind: 'create'; ids: string[]; note?: string }
    | { kind: 'update'; settlementId: string; addIds?: string[]; removeIds?: string[] }
    | { kind: 'dissolve'; settlementId: string },
  message: string,
): Promise<void> {
  const before = useAppStore.getState().transactions;
  try {
    const rows =
      action.kind === 'create'
        ? await send('/api/settlements', 'POST', { ids: action.ids, note: action.note })
        : action.kind === 'update'
          ? await send(`/api/settlements/${action.settlementId}`, 'PATCH', {
              addIds: action.addIds,
              removeIds: action.removeIds,
            })
          : await send(`/api/settlements/${action.settlementId}`, 'DELETE');
    land(rows);
    const changes = diffTransactions(before, rows);
    notify(message, {
      undo: () =>
        undoChanges(undoRequests(changes)).then(
          () => notify('Change undone'),
          (error: Error) => notify(error.message, { tone: 'error' }),
        ),
    });
  } catch (error) {
    notify((error as Error).message, { tone: 'error' });
  }
}

/**
 * Table edits go through TanStack Query for loading/error and land in
 * Zustand, which every view reads. Each edit toasts what it did; category
 * and review edits offer Undo.
 */
export function useTransactionEdits() {
  return useMutation({
    mutationFn: async ({
      body,
    }: {
      body: EditBody;
      message: string;
      undoable?: boolean;
    }) => {
      const before = useAppStore.getState().transactions;
      const rows = await patch(body);
      return { before, rows };
    },
    onSuccess: ({ before, rows }, { message, undoable = true }) => {
      land(rows);
      const changes = diffTransactions(before, rows);
      if (changes.length === 0 || message === "") return;
      notify(message, {
        undo: undoable
          ? () => {
              undoChanges(undoRequests(changes)).then(
                () => notify('Change undone'),
                (error: Error) => notify(error.message, { tone: 'error' }),
              );
            }
          : undefined,
      });
    },
    onError: (error: Error) => notify(error.message, { tone: 'error' }),
  });
}
