import { create } from 'zustand';
import { persist } from 'zustand/middleware';

/** Review-session state, not persisted: skips last until the next visit, so
 * "skip" means "not now", never "never". */
interface ReviewState {
  skipped: ReadonlySet<string>;
  skip: (pattern: string) => void;
  unskipAll: () => void;
  bannerDismissed: boolean;
  dismissBanner: () => void;
}

export const useReviewStore = create<ReviewState>()((set) => ({
  skipped: new Set(),
  skip: (pattern) => set((s) => ({ skipped: new Set(s.skipped).add(pattern) })),
  unskipAll: () => set({ skipped: new Set() }),
  bannerDismissed: false,
  dismissBanner: () => set({ bannerDismissed: true }),
}));

/** Settlement suggestions the user said no to (by credit id). Persisted: a
 * "these aren't related" answer should not come back every visit. */
interface SettlementDismissals {
  dismissed: string[];
  dismiss: (creditId: string) => void;
}

export const useSettlementDismissals = create<SettlementDismissals>()(
  persist(
    (set) => ({
      dismissed: [],
      dismiss: (creditId) => set((s) => ({ dismissed: [...s.dismissed, creditId].slice(-500) })),
    }),
    { name: 'spendium-settlement-dismissed' },
  ),
);
