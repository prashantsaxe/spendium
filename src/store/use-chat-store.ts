import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { ChatFilterState, RecentQueryRow } from '@/lib/agent-plan';
import type { CategoryType } from '@/lib/categories';
import type { ChangeSummary } from '@/lib/change-diff';

/** What a mutating reply actually changed, computed client-side by diffing
 * the store before and after (never taken from the model's prose). */
export interface ChatReceipt {
  summary: ChangeSummary;
  ids: string[];
  rules: { pattern: string; category: CategoryType }[];
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  /** Ids of the query_transactions rows this assistant reply was based on
   * (the rows themselves only ever carry SANITIZED particulars — see
   * agent-tools). chat-panel hydrates full, unsanitized detail for display
   * from the app store by these ids, so no raw text needs to live here. */
  rowIds?: string[];
  receipt?: ChatReceipt;
  /** A failed request: shown with Retry, which resends `retryText`. */
  error?: boolean;
  retryText?: string;
}

const emptyFilterState = (): ChatFilterState => ({
  excludedCategories: [],
  includedCategories: [],
});

interface ChatState {
  messages: ChatMessage[];
  /** Structured query scope for follow-up refinement chains — sent with every
   * request and updated from each response so it survives the 1-turn window. */
  filterState: ChatFilterState;
  /** Rows of the most recent query_transactions result (for references like
   * "mark that one"). Sent with every request; cleared with `clear()`. */
  lastResultRows: RecentQueryRow[];
  /** One-shot prefill set by the confidence indicator's click — ChatPanel
   * consumes it (focuses the input) then clears it. Setting it also fills
   * `input`, so prefill never requires a setState inside an effect. */
  pendingPrompt: string | null;
  /** Draft of the composer input — lives here (not component state) so an
   * external click can fill it store-side. Not persisted. */
  input: string;
  addMessage: (message: ChatMessage) => void;
  setFilterState: (scope: ChatFilterState) => void;
  setLastResultRows: (rows: RecentQueryRow[] | null) => void;
  setInput: (value: string) => void;
  setPendingPrompt: (prompt: string) => void;
  clearPendingPrompt: () => void;
  clear: () => void;
}

/** Session-scoped chat history. Persisted for display across reloads; the API
 * only ever receives the CURRENT message plus the immediately preceding
 * exchange (last user message + assistant reply) as short-term context —
 * never this full log. The rules table is the long-term memory. */
export const useChatStore = create<ChatState>()(
  persist(
    (set) => ({
      messages: [],
      filterState: emptyFilterState(),
      lastResultRows: [],
      pendingPrompt: null,
      input: '',
      addMessage: (message) =>
        set((state) => ({ messages: [...state.messages, message] })),
      setFilterState: (filterState) => set({ filterState }),
      setLastResultRows: (rows) => set({ lastResultRows: rows ?? [] }),
      setInput: (input) => set({ input }),
      setPendingPrompt: (prompt) =>
        set({ pendingPrompt: prompt, input: prompt }),
      clearPendingPrompt: () => set({ pendingPrompt: null }),
      clear: () =>
        set({
          messages: [],
          filterState: emptyFilterState(),
          lastResultRows: [],
          pendingPrompt: null,
        }),
    }),
    {
      name: 'spendium-chat',
      // pendingPrompt is one-shot UI state — never persisted. Older persisted
      // state may lack the scope fields — never let them hydrate as undefined
      // (the request schema would reject the payload).
      partialize: (state) => ({
        messages: state.messages,
        filterState: state.filterState,
        lastResultRows: state.lastResultRows,
      }),
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<ChatState>;
        return {
          ...current,
          messages: Array.isArray(p.messages) ? p.messages : current.messages,
          filterState: p.filterState ?? current.filterState,
          lastResultRows: p.lastResultRows ?? current.lastResultRows,
        };
      },
    },
  ),
);
