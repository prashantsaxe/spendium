import { Check } from 'lucide-react';
import { cn } from 'cn';
import { CategoryLabel } from '@/components/category-label';
import { Money } from '@/components/money';

/**
 * The auth page's product shot (a still, built to the Stageshow rules):
 * the moment a correction lands. The ledger runs off the right and bottom
 * edges; three Brewhouse payments carry the brass "just changed" wash; the
 * Review card that caused it straddles the window's header (chrome, not
 * content). Real words only on the story: the vendor, its category, the
 * amounts and the saved answer. Everything else is filler bars.
 *
 * Illustrative, synthetic data. A still on purpose: someone typing a
 * password shouldn't have a loop moving beside the field.
 */

type Row = { kind: 'story'; day: string; amount: number } | { kind: 'filler'; w: [number, number, number] };

const ROWS: Row[] = [
  { kind: 'story', day: '12 Nov', amount: 160 },
  { kind: 'filler', w: [62, 48, 40] },
  { kind: 'story', day: '5 Nov', amount: 220 },
  { kind: 'filler', w: [44, 58, 46] },
  { kind: 'filler', w: [70, 40, 36] },
  { kind: 'story', day: '1 Nov', amount: 180 },
  { kind: 'filler', w: [52, 52, 44] },
  { kind: 'filler', w: [60, 44, 38] },
  { kind: 'filler', w: [48, 56, 42] },
  { kind: 'filler', w: [56, 46, 40] },
  { kind: 'filler', w: [42, 60, 44] },
  { kind: 'filler', w: [64, 50, 38] },
  { kind: 'filler', w: [50, 42, 46] },
];

const GRID = 'grid grid-cols-[4.5rem_10rem_11rem_6rem_1fr] items-center gap-x-4';

export function AuthShowcase() {
  return (
    <aside
      aria-hidden
      className="relative hidden h-screen overflow-hidden border-l border-border bg-surface xl:sticky xl:top-0 xl:block"
    >
      <div className="absolute top-[11%] left-14 max-w-md pr-6">
        <p className="page-title text-[34px] leading-[1.12] text-balance">
          Correct it once. Spendium remembers.
        </p>
        <p className="mt-3 max-w-sm text-[14px] text-muted-foreground">
          Say what a vendor is, and every payment to it, in this statement and the next, sorts itself.
        </p>
      </div>

      {/* The ledger: bleeds off right and bottom. */}
      <div className="absolute top-[34%] left-14 w-[900px] rounded-xl border border-border-strong bg-background shadow-[var(--shadow-float)]">
        <div className="flex h-12 items-center gap-3 border-b border-border px-5">
          <span className="page-title text-[19px]">Transactions</span>
          <span className="ml-6 h-6 w-40 rounded-md border border-border" />
          <span className="h-6 w-20 rounded-md border border-border" />
        </div>
        <div className={cn(GRID, 'h-9 border-b border-border px-5 text-[11px] text-subtle')}>
          <span>Date</span>
          <span>Vendor</span>
          <span>Category</span>
          <span className="text-right">Amount</span>
          <span />
        </div>
        {ROWS.map((row, i) =>
          row.kind === 'story' ? (
            <div key={i} className={cn(GRID, 'h-11 border-b border-border bg-accent-soft px-5 text-[13px]')}>
              <span className="text-muted-foreground tabular-nums">{row.day}</span>
              <span>Brewhouse Cafe</span>
              <CategoryLabel category="Food & Grocery" />
              <Money amount={row.amount} className="text-right" />
              <span />
            </div>
          ) : (
            <div key={i} className={cn(GRID, 'h-11 border-b border-border px-5')}>
              <span className="h-1.5 w-9 rounded-full bg-raised" />
              <span className="h-1.5 rounded-full bg-raised" style={{ width: `${row.w[0]}%` }} />
              <span className="h-1.5 rounded-full bg-raised" style={{ width: `${row.w[1]}%` }} />
              <span className="ml-auto h-1.5 rounded-full bg-raised" style={{ width: `${row.w[2]}%` }} />
              <span />
            </div>
          ),
        )}
      </div>

      {/* The answer that caused it: straddles the window's header. */}
      <div className="absolute top-[calc(34%-4.75rem)] right-14 w-72 rounded-lg border border-border-strong bg-raised p-4 shadow-[var(--shadow-float)]">
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-[14px] font-medium">Brewhouse Cafe</span>
          <span className="text-[12px] text-muted-foreground tabular-nums">3 payments</span>
        </div>
        <p className="mt-3 flex items-center gap-2 text-[13px]">
          <span className="grid size-5 shrink-0 place-items-center rounded-full bg-series/20 text-series">
            <Check className="size-3" strokeWidth={3} />
          </span>
          Saved as <CategoryLabel category="Food & Grocery" />
        </p>
        <p className="mt-2 text-[12px] text-muted-foreground">Future statements will sort it the same way.</p>
      </div>
    </aside>
  );
}
