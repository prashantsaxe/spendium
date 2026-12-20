'use client';

import { ArrowRight } from 'lucide-react';
import { useMemo, useState } from 'react';
import { cn } from 'cn';
import { CategoryTile } from '@/components/category-label';
import { Money } from '@/components/money';
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import type { CategoryType } from '@/lib/categories';
import { bucketOf, computeVendorLeaderboard, type CategorySlice } from '@/lib/dashboard';
import { formatDay, formatInrWhole, formatNumber } from '@/lib/format';
import { prettyVendor } from '@/lib/vendor';
import { useDateFilteredRows } from '@/store/use-dashboard-store';
import { ChangeChip } from './change-chip';
import { useOpenInLedger } from './panel';

const VENDORS_SHOWN = 5;

/**
 * Everything behind one category for the period: the total, which vendors
 * made it up (tap one to narrow the list) and every payment, newest first.
 * Reads the live rows, so a correction made in the copilot while it's open
 * shows up here. The ledger is one tap away for bulk edits.
 */
export function CategorySheet({
  category,
  open,
  onOpenChange,
  slice,
  baselineLabel,
}: {
  category: CategoryType | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  slice: CategorySlice | null;
  baselineLabel?: string;
}) {
  const rows = useDateFilteredRows();
  const ledger = useOpenInLedger();
  const [vendor, setVendor] = useState<string | null>(null);
  const [allVendors, setAllVendors] = useState(false);

  // Spending plus the category's refunds (credits show as credits).
  const categoryRows = useMemo(
    () =>
      category
        ? rows.filter((row) => {
            const bucket = bucketOf(row);
            return (bucket === 'spent' || bucket === 'refund') && (row.category ?? 'Unknown') === category;
          })
        : [],
    [rows, category],
  );
  const vendors = useMemo(() => computeVendorLeaderboard(categoryRows), [categoryRows]);
  const payments = useMemo(
    () =>
      categoryRows
        .filter((row) => vendor === null || prettyVendor(row.particulars).toLowerCase() === vendor)
        .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.amount - a.amount)),
    [categoryRows, vendor],
  );
  const maxVendor = vendors[0]?.total ?? 0;
  const shownVendors = allVendors ? vendors : vendors.slice(0, VENDORS_SHOWN);

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      // Reset the narrowing once the sheet has finished sliding out.
      onOpenChangeComplete={(isOpen) => {
        if (!isOpen) {
          setVendor(null);
          setAllVendors(false);
        }
      }}
    >
      <SheetContent>
        {category && (
          <>
            <SheetHeader>
              <div className="flex items-center gap-3">
                <CategoryTile category={category} size={36} />
                <div className="min-w-0">
                  <SheetTitle className="truncate">{category}</SheetTitle>
                  <SheetDescription>
                    {slice
                      ? `${slice.count} payment${slice.count === 1 ? '' : 's'} · ${formatNumber(slice.share * 100, slice.share < 0.1 ? 1 : 0)}% of spending`
                      : 'Nothing spent here in this range'}
                  </SheetDescription>
                </div>
              </div>
              {slice && (
                <p className="mt-4 flex items-baseline gap-3">
                  <span className="figure text-[30px] leading-none">{formatInrWhole(slice.total)}</span>
                  <ChangeChip
                    total={slice.total}
                    prev={slice.prevTotal}
                    label={baselineLabel}
                    className="text-[13px]"
                  />
                  {baselineLabel && slice.prevTotal !== null && slice.prevTotal > 0 && (
                    <span className="text-[12px] text-muted-foreground">vs {baselineLabel}</span>
                  )}
                </p>
              )}
              <SheetClose />
            </SheetHeader>

            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4">
              {vendors.length > 1 && (
                <section aria-label="Vendors" className="mb-5">
                  <h3 className="mb-1.5 text-[12px] font-medium text-muted-foreground">Where in this category</h3>
                  <ul className="-mx-2 flex flex-col">
                    {shownVendors.map((v) => {
                      const key = v.vendor.toLowerCase();
                      const on = vendor === key;
                      return (
                        <li key={key}>
                          <button
                            type="button"
                            aria-pressed={on}
                            onClick={() => setVendor(on ? null : key)}
                            className={cn(
                              'grid w-full cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 gap-y-1 rounded-md px-2 py-1.5 text-left transition-colors duration-[var(--duration-quick)] hover:bg-raised',
                              on && 'bg-raised',
                              vendor !== null && !on && 'opacity-55',
                            )}
                          >
                            <span className="truncate text-[13px]">{v.vendor}</span>
                            <span className="text-right text-[13px] tabular-nums">
                              {formatInrWhole(v.total)}
                              <span className="ml-1.5 text-[12px] text-muted-foreground">{v.count}×</span>
                            </span>
                            <span aria-hidden className="col-span-2 h-[3px] rounded-full bg-border">
                              <span
                                className="block h-full rounded-full bg-series opacity-80"
                                style={{ width: `${Math.max((v.total / maxVendor) * 100, 2)}%` }}
                              />
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                  {vendors.length > VENDORS_SHOWN && (
                    <button
                      type="button"
                      onClick={() => setAllVendors((v) => !v)}
                      className="mt-1 rounded-md px-0 py-1 text-[13px] text-muted-foreground transition-colors hover:text-foreground"
                    >
                      {allVendors ? 'Show fewer' : `Show all ${vendors.length}`}
                    </button>
                  )}
                </section>
              )}

              <section aria-label="Payments">
                <h3 className="mb-1.5 flex items-baseline justify-between text-[12px] font-medium text-muted-foreground">
                  <span>
                    {vendor === null ? 'All payments' : `Payments to ${vendors.find((v) => v.vendor.toLowerCase() === vendor)?.vendor ?? ''}`}
                  </span>
                  {vendor !== null && (
                    <button
                      type="button"
                      onClick={() => setVendor(null)}
                      className="font-normal text-accent transition-opacity hover:opacity-80"
                    >
                      Show all
                    </button>
                  )}
                </h3>
                <ul className="divide-y divide-border/70 border-y border-border/70">
                  {payments.map((row) => (
                    <li
                      key={row.id}
                      title={row.particulars}
                      className="flex items-center gap-3 py-2 text-[13px]"
                    >
                      <span className="w-12 shrink-0 text-[12px] text-muted-foreground tabular-nums">
                        {formatDay(row.date)}
                      </span>
                      <span className="min-w-0 flex-1 truncate">{prettyVendor(row.particulars)}</span>
                      <Money amount={row.amount} type={row.type} className="shrink-0 text-right" />
                    </li>
                  ))}
                  {payments.length === 0 && (
                    <li className="py-6 text-center text-[13px] text-muted-foreground">No payments.</li>
                  )}
                </ul>
              </section>
            </div>

            <footer className="shrink-0 border-t border-border px-5 py-3">
              <button
                type="button"
                onClick={() => {
                  onOpenChange(false);
                  ledger.category(category);
                }}
                className="group flex w-full cursor-pointer items-center justify-between rounded-md px-2 py-1.5 text-[13px] text-muted-foreground transition-colors hover:bg-raised hover:text-foreground"
              >
                Open in Transactions to edit
                <ArrowRight
                  aria-hidden
                  className="size-3.5 transition-transform duration-[var(--duration-quick)] ease-[var(--ease-smooth-out)] group-hover:translate-x-0.5"
                />
              </button>
            </footer>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
