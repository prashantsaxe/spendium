import { useMemo } from 'react';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Transaction } from '@/db/schema';
import {
  comparisonWindows,
  dateFilteredRows,
  type DateRange,
} from '@/lib/dashboard';
import { countedRows, settledSpend } from '@/lib/settlements';
import { useAppStore } from './use-app-store';

export type DashboardView = 'all' | 'review';
export type DateMode = 'full' | 'custom';

/** Dashboard-only UI state: view (all ↔ review) and date-range mode
 * (full statement / custom range). Sort, trip pinning, review-source
 * and category drill-down are gone with the redesigned table.
 *
 * Deliberately SEPARATE from the chat's `filterState` scope: the chat model
 * mutates its scope autonomously (including `reset` on fresh topics), and a
 * model-driven reset must never silently wipe the dashboard's filters. The
 * date RANGE LOGIC is still shared — derivation goes through agent-plan's
 * `filterTransactions`, the same function the query_transactions tool uses. */
interface DashboardState {
  view: DashboardView;
  dateMode: DateMode;
  customRange: { from: string; to: string };
  monthFilter: string | null;
  /** Copilot dock open on desktop (persisted). Mobile uses a sheet instead. */
  copilotOpen: boolean;
  setCopilotOpen: (open: boolean) => void;
  setView: (view: DashboardView) => void;
  setDateMode: (mode: DateMode) => void;
  setCustomDate: (bound: 'from' | 'to', value: string) => void;
  setMonthFilter: (month: string | null) => void;
}

export const useDashboardStore = create<DashboardState>()(
  persist(
    (set) => ({
      view: 'all',
      dateMode: 'full',
      customRange: { from: '', to: '' },
      monthFilter: null,
      copilotOpen: true,
      setCopilotOpen: (copilotOpen) => set({ copilotOpen }),
      setView: (view) => set({ view }),
      setDateMode: (dateMode) => set({ dateMode }),
      setCustomDate: (bound, value) =>
        set((state) => ({
          customRange: { ...state.customRange, [bound]: value },
        })),
      setMonthFilter: (monthFilter) => set({ monthFilter }),
    }),
    {
      name: 'spendium-dashboard',
      partialize: (state) => ({
        view: state.view,
        dateMode: state.dateMode,
        customRange: state.customRange,
        monthFilter: state.monthFilter,
        copilotOpen: state.copilotOpen,
      }),
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<DashboardState>;
        return {
          ...current,
          view: p.view === 'review' ? 'review' : 'all',
          dateMode: p.dateMode === 'custom' ? 'custom' : 'full',
          customRange: p.customRange ?? current.customRange,
          monthFilter: typeof p.monthFilter === 'string' ? p.monthFilter : null,
          copilotOpen: p.copilotOpen !== false,
        };
      },
    },
  ),
);

/** The active date range for the current mode, or null (= full statement). */
export function effectiveDateRange(
  state: {
    dateMode: DateMode;
    customRange: { from: string; to: string };
  },
  monthFilter?: string | null,
): DateRange | null {
  if (state.dateMode === 'custom') {
    const { from, to } = state.customRange;
    if (!from || !to || from > to) return null;
    return { from, to };
  }
  if (monthFilter) {
    const [yStr, mStr] = monthFilter.split('-');
    const y = Number(yStr);
    const m = Number(mStr);
    if (!Number.isFinite(y) || !Number.isFinite(m) || m < 1 || m > 12) return null;
    const from = `${yStr}-${mStr}-01`;
    const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const to = `${yStr}-${mStr}-${String(lastDay).padStart(2, '0')}`;
    return { from, to };
  }
  return null;
}

function useActiveRange(): DateRange | null {
  const dateMode = useDashboardStore((state) => state.dateMode);
  const customRange = useDashboardStore((state) => state.customRange);
  const monthFilter = useDashboardStore((state) => state.monthFilter);
  return effectiveDateRange({ dateMode, customRange }, monthFilter);
}

/** Store rows narrowed to the active date range, as the totals count them:
 * settled rows (money passed through you) drop out or keep only their
 * uncovered part. What the overview's figures and charts read. Subscribes
 * to BOTH stores so a chat correction (app store) or a date change
 * (dashboard store) re-renders live, no reload. */
export function useDateFilteredRows(): Transaction[] {
  const transactions = useAppStore((state) => state.transactions);
  const range = useActiveRange();
  const counted = useMemo(() => countedRows(transactions), [transactions]);
  return dateFilteredRows(counted, range);
}

/**
 * The rows of the period before the active one, for "vs August" figures, and
 * what to call it. Null with no range picked (a whole statement has nothing
 * before it to compare to) or when the data doesn't reach back that far.
 * Same windows as the pace chart and the KPI note, from `comparisonWindows`.
 */
export function useBaselineRows(): { rows: Transaction[]; label: string } | null {
  const transactions = useAppStore((state) => state.transactions);
  const range = useActiveRange();
  const from = range?.from;
  const to = range?.to;
  return useMemo(() => {
    if (!from || !to) return null;
    const windows = comparisonWindows(transactions, { from, to });
    if (!windows?.baselineWindow) return null;
    const { baselineWindow, baselineKind } = windows;
    return {
      rows: dateFilteredRows(countedRows(transactions), baselineWindow),
      label:
        baselineKind === 'month'
          ? MONTHS[Number(baselineWindow.from.slice(5, 7)) - 1]!
          : `the ${Math.round((Date.parse(baselineWindow.to) - Date.parse(baselineWindow.from)) / 86400000) + 1} days before`,
    };
  }, [transactions, from, to]);
}

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

/** Spending in the active range that someone else covered (settlements). */
export function useSettledSpend(): number {
  const transactions = useAppStore((state) => state.transactions);
  const range = useActiveRange();
  const from = range?.from;
  const to = range?.to;
  return useMemo(
    () =>
      settledSpend(
        dateFilteredRows(transactions, from && to ? { from, to } : null),
        transactions,
      ),
    [transactions, from, to],
  );
}
