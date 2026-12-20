import { create } from 'zustand';
import { EMPTY_FILTERS, type TableFilters, type TableSort } from '@/lib/table-filters';

/** Transactions-screen UI state: filters, sort, selection and the one
 * expanded row. Not persisted. Filters survive route changes within a
 * session (so "View all" from the copilot can pin ids, then navigate). */
interface TableState {
  filters: TableFilters;
  sort: TableSort;
  selected: ReadonlySet<string>;
  expandedId: string | null;
  setFilter: <K extends keyof TableFilters>(key: K, value: TableFilters[K]) => void;
  resetFilters: () => void;
  /** Why the pinned rows are shown, finishing "Showing the N transactions …". */
  pinLabel: string;
  /** Show exactly these rows (a copilot answer's result list, a chart mark). */
  pinIds: (ids: string[], label?: string) => void;
  setSort: (sort: TableSort) => void;
  toggleSelected: (id: string) => void;
  setSelected: (ids: Iterable<string>) => void;
  clearSelected: () => void;
  setExpanded: (id: string | null) => void;
}

export const useTableStore = create<TableState>()((set) => ({
  filters: EMPTY_FILTERS,
  sort: { key: 'date', dir: 'desc' },
  selected: new Set(),
  expandedId: null,
  pinLabel: 'from a copilot answer',
  setFilter: (key, value) =>
    set((state) => ({ filters: { ...state.filters, [key]: value } })),
  resetFilters: () => set({ filters: EMPTY_FILTERS }),
  pinIds: (ids, label = 'from a copilot answer') =>
    set({ filters: { ...EMPTY_FILTERS, ids }, selected: new Set(), pinLabel: label }),
  setSort: (sort) => set({ sort }),
  toggleSelected: (id) =>
    set((state) => {
      const next = new Set(state.selected);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return { selected: next };
    }),
  setSelected: (ids) => set({ selected: new Set(ids) }),
  clearSelected: () => set({ selected: new Set() }),
  setExpanded: (expandedId) => set({ expandedId }),
}));
