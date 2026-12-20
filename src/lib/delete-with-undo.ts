/**
 * Deleting with an Undo window. Rows leave the store at once (every screen
 * updates), a toast offers Undo, and the server delete is sent only when the
 * toast goes away without Undo. So Undo needs no restore endpoint: until the
 * toast closes, nothing has been deleted on the server.
 *
 * If the tab closes during the window, pending deletes are sent with
 * keepalive. A delete that can't be sent fails safe: the rows come back on
 * the next load.
 */
import { useAppStore } from '@/store/use-app-store';
import { useTableStore } from '@/store/use-table-store';
import { notify } from './toast';

/** Browsers cap keepalive request bodies at 64 KB. */
const KEEPALIVE_MAX_BYTES = 60_000;

const pending = new Map<number, () => void>();
let seq = 0;
let listening = false;

function flushOnPageHide() {
  if (listening || typeof window === 'undefined') return;
  listening = true;
  window.addEventListener('pagehide', () => {
    for (const commit of [...pending.values()]) commit();
  });
}

export interface DeleteRequest {
  /** Rows to take out of the store now. */
  ids: string[];
  /** Delete this whole upload (statement record and its rows) instead of `ids`. */
  statementId?: string;
  /** Toast title, e.g. "3 transactions deleted". */
  title: string;
  /** After the server confirms. */
  onDeleted?: (deletedIds: string[]) => void;
}

export function deleteWithUndo({ ids, statementId, title, onDeleted }: DeleteRequest) {
  if (ids.length === 0 && !statementId) return;
  const app = useAppStore.getState();
  const removed = app.removeTransactions(ids);
  const table = useTableStore.getState();
  const gone = new Set(ids);
  table.setSelected([...table.selected].filter((id) => !gone.has(id)));

  let state: 'pending' | 'undone' | 'sent' = 'pending';
  const key = ++seq;
  const body = JSON.stringify(statementId ? { statementId } : { ids });

  const restore = () => {
    const store = useAppStore.getState();
    store.restoreTransactions(removed);
    store.markChanged(removed.map((r) => r.row.id));
  };

  const send = (onUnload: boolean) => {
    if (state !== 'pending') return;
    state = 'sent';
    pending.delete(key);
    fetch('/api/transactions', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body,
      keepalive: onUnload && body.length <= KEEPALIVE_MAX_BYTES,
    })
      .then(async (res) => {
        // 404: already gone, which is what was asked for.
        if (res.status === 404) return onDeleted?.([]);
        const json = await res.json().catch(() => null);
        if (!res.ok) throw new Error(json?.error ?? 'Could not delete.');
        onDeleted?.(json?.deleted ?? []);
      })
      .catch((error: Error) => {
        if (onUnload) return;
        restore();
        notify(`${error.message} The rows are back.`, { tone: 'error' });
      });
  };

  pending.set(key, () => send(true));
  flushOnPageHide();

  notify(title, {
    undo: () => {
      if (state !== 'pending') return;
      state = 'undone';
      pending.delete(key);
      restore();
    },
    onClose: () => send(false),
  });
}

export function countLabel(n: number): string {
  return `${n} ${n === 1 ? 'transaction' : 'transactions'}`;
}
