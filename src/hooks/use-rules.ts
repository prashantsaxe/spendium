'use client';

import { useMutation } from '@tanstack/react-query';
import type { Rule, Transaction } from '@/db/schema';
import type { CategoryType } from '@/lib/categories';
import { diffTransactions, undoRequests, type RowChange } from '@/lib/change-diff';
import { notify } from '@/lib/toast';
import { useAppStore } from '@/store/use-app-store';

/**
 * Rule mutations from the UI (Review and Rules screens). Each writes the
 * server's answer into the store, so KPIs, charts and the table move live,
 * and keeps the before-state of every row it touched, so Undo can put it back.
 */

export interface RuleWrite {
  action: 'insert' | 'append-alternate' | 'noop' | 'update';
  rule: Rule | null;
  transactions: Transaction[];
  /** Rows as they were before this write, for Undo. */
  changes: RowChange[];
}

async function send(url: string, method: string, body?: unknown) {
  const res = await fetch(url, {
    method,
    headers: body ? { 'content-type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new Error(json?.error ?? 'That didn’t save. Try again.');
  return json;
}

function withChanges(data: { transactions: Transaction[] }): RowChange[] {
  return diffTransactions(useAppStore.getState().transactions, data.transactions);
}

function landRows(data: { rule: Rule | null; transactions: Transaction[] }) {
  const app = useAppStore.getState();
  if (data.rule) app.upsertRule(data.rule);
  app.applyRows(data.transactions);
  app.markChanged(data.transactions.map((t) => t.id));
}

/** Put rows back the way `changes` found them. */
export async function restoreRows(changes: readonly RowChange[]) {
  const restored: Transaction[] = [];
  for (const body of undoRequests(changes)) {
    const json = await send('/api/transactions', 'PATCH', body);
    restored.push(...(json.transactions as Transaction[]));
  }
  const app = useAppStore.getState();
  app.applyRows(restored);
  app.markChanged(restored.map((t) => t.id));
}

/** "This vendor is always X" (POST /api/rules). */
export function useSaveRule() {
  return useMutation({
    mutationFn: async (vars: { vendorPattern: string; category: CategoryType }): Promise<RuleWrite> => {
      const data = await send('/api/rules', 'POST', vars);
      return { ...data, changes: withChanges(data) };
    },
    onSuccess: landRows,
    onError: (error) => notify('Not saved', { description: error.message, tone: 'error' }),
  });
}

/** Undo a Review answer: remove the rule it created, restore the rows. */
export async function undoRuleWrite(write: RuleWrite) {
  if (write.action === 'insert' && write.rule) {
    await send(`/api/rules/${write.rule.id}`, 'DELETE');
    useAppStore.getState().removeRule(write.rule.id);
  }
  await restoreRows(write.changes);
}

/** Change a rule's category (settles a conflict) and re-apply it. */
export function useUpdateRule() {
  return useMutation({
    mutationFn: async (vars: { id: string; category: CategoryType }): Promise<RuleWrite> => {
      const data = await send(`/api/rules/${vars.id}`, 'PATCH', { category: vars.category });
      return { action: 'update', ...data, changes: withChanges(data) };
    },
    onSuccess: landRows,
    onError: (error) => notify('Not saved', { description: error.message, tone: 'error' }),
  });
}

/** Change which way a rule applies (money in / out / both) or whether it
 * only asks. Doesn't touch existing payments. */
export function useRuleBehaviour() {
  return useMutation({
    mutationFn: async (vars: {
      id: string;
      direction?: 'any' | 'debit' | 'credit';
      mode?: 'categorize' | 'ask';
    }): Promise<{ rule: Rule }> => {
      const { id, ...body } = vars;
      return send(`/api/rules/${id}`, 'PATCH', body);
    },
    onSuccess: ({ rule }) => useAppStore.getState().upsertRule(rule),
    onError: (error) => notify('Not saved', { description: error.message, tone: 'error' }),
  });
}

export function useDeleteRule() {
  return useMutation({
    mutationFn: (id: string) => send(`/api/rules/${id}`, 'DELETE') as Promise<{ id: string }>,
    onSuccess: ({ id }) => useAppStore.getState().removeRule(id),
    onError: (error) => notify('Not removed', { description: error.message, tone: 'error' }),
  });
}
