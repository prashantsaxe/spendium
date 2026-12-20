import { create } from 'zustand';
import type { Rule, Transaction } from '@/db/schema';

/** A row taken out of the store, with where it was. */
export interface RemovedRow {
  index: number;
  row: Transaction;
}

interface AppState {
  transactions: Transaction[];
  rules: Rule[];
  /** True once the server rows have been written in (StoreHydrator). Lets
   * screens show skeletons instead of a misleading empty state on first paint. */
  hydrated: boolean;
  hydrate: (transactions: Transaction[], rules: Rule[]) => void;
  /** Merge server-returned rows into the array in place (keeps order). */
  applyRows: (rows: Transaction[]) => void;
  /** Rows changed by the last mutation, for the brass "just changed" wash.
   * `at` makes repeated changes to the same rows re-trigger it. */
  changed: { ids: ReadonlySet<string>; at: number } | null;
  markChanged: (ids: Iterable<string>) => void;
  setTransactions: (transactions: Transaction[]) => void;
  /** Add a new statement's rows (replacing any with the same id). */
  addTransactions: (rows: Transaction[]) => void;
  updateTransaction: (id: string, patch: Partial<Transaction>) => void;
  removeTransaction: (id: string) => void;
  /** Take rows out; returns them with their positions, for restoreTransactions. */
  removeTransactions: (ids: Iterable<string>) => RemovedRow[];
  /** Put removed rows back where they were (an undone delete). */
  restoreTransactions: (removed: RemovedRow[]) => void;
  setRules: (rules: Rule[]) => void;
  addRule: (rule: Rule) => void;
  /** Insert or replace by id (a rule saved from Review may already exist). */
  upsertRule: (rule: Rule) => void;
  removeRule: (id: string) => void;
  reset: () => void;
}

export const useAppStore = create<AppState>()((set) => ({
  transactions: [],
  rules: [],
  hydrated: false,
  hydrate: (transactions, rules) => set({ transactions, rules, hydrated: true }),
  applyRows: (rows) =>
    set((state) => {
      const byId = new Map(rows.map((row) => [row.id, row]));
      return {
        transactions: state.transactions.map((txn) => byId.get(txn.id) ?? txn),
      };
    }),
  changed: null,
  markChanged: (ids) => {
    const set_ = new Set(ids);
    if (set_.size > 0) set({ changed: { ids: set_, at: Date.now() } });
  },
  setTransactions: (transactions) => set({ transactions }),
  addTransactions: (rows) =>
    set((state) => {
      const incoming = new Set(rows.map((row) => row.id));
      return {
        transactions: [...state.transactions.filter((txn) => !incoming.has(txn.id)), ...rows],
      };
    }),
  updateTransaction: (id, patch) =>
    set((state) => ({
      transactions: state.transactions.map((txn) =>
        txn.id === id ? { ...txn, ...patch } : txn,
      ),
    })),
  removeTransaction: (id) =>
    set((state) => ({
      transactions: state.transactions.filter((txn) => txn.id !== id),
    })),
  removeTransactions: (ids) => {
    const drop = new Set(ids);
    const removed: RemovedRow[] = [];
    set((state) => {
      const kept: Transaction[] = [];
      state.transactions.forEach((row, index) => {
        if (drop.has(row.id)) removed.push({ index, row });
        else kept.push(row);
      });
      return { transactions: kept };
    });
    return removed;
  },
  restoreTransactions: (removed) =>
    set((state) => {
      const present = new Set(state.transactions.map((t) => t.id));
      const next = [...state.transactions];
      // Ascending original index: each insert lands where it used to be.
      for (const { index, row } of [...removed].sort((a, b) => a.index - b.index)) {
        if (!present.has(row.id)) next.splice(Math.min(index, next.length), 0, row);
      }
      return { transactions: next };
    }),
  setRules: (rules) => set({ rules }),
  addRule: (rule) =>
    set((state) => ({ rules: [...state.rules, rule] })),
  upsertRule: (rule) =>
    set((state) => ({
      rules: state.rules.some((r) => r.id === rule.id)
        ? state.rules.map((r) => (r.id === rule.id ? rule : r))
        : [...state.rules, rule],
    })),
  removeRule: (id) =>
    set((state) => ({ rules: state.rules.filter((rule) => rule.id !== id) })),
  reset: () => set({ transactions: [], rules: [] }),
}));
