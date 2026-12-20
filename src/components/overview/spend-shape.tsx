'use client';

import Link from 'next/link';
import { useMemo } from 'react';
import { computeNatureSplit, reviewCounts, type SpendNature } from '@/lib/dashboard';
import { formatInr, formatNumber } from '@/lib/format';
import { useAppStore } from '@/store/use-app-store';
import { useDateFilteredRows } from '@/store/use-dashboard-store';
import { Panel, PanelEmpty } from './panel';

const NATURES: { key: SpendNature; label: string; hint: string; swatch: string }[] = [
  { key: 'essential', label: 'Essential', hint: 'Bills, health, transport, fees', swatch: 'bg-nature-essential' },
  { key: 'flexible', label: 'Flexible', hint: 'Food, clothes', swatch: 'bg-nature-flexible' },
  { key: 'discretionary', label: 'Discretionary', hint: 'Shopping, trips, other', swatch: 'bg-nature-discretionary' },
  { key: 'unsorted', label: 'Unsorted', hint: 'Not categorised yet', swatch: 'hatch' },
];

/**
 * How cuttable the spending is: one segmented bar (an ordinal sage ramp,
 * brightest where cutting is easiest) with a labelled legend, then a quiet
 * trust line, since every number on this page is only as good as the
 * categories under it.
 */
export function SpendShape() {
  const rows = useDateFilteredRows();
  const rules = useAppStore((s) => s.rules);
  const split = useMemo(() => computeNatureSplit(rows), [rows]);
  const review = useMemo(() => reviewCounts(rows, rules), [rows, rules]);
  const shown = NATURES.filter((n) => split[n.key] > 0);

  return (
    <Panel title="How cuttable">
      {split.total === 0 ? (
        <PanelEmpty>No spending in this range.</PanelEmpty>
      ) : (
        <div className="flex flex-1 flex-col">
          <div
            role="img"
            aria-label={shown.map((n) => `${n.label} ${formatInr(split[n.key])}`).join(', ')}
            className="flex h-2.5 gap-[2px] overflow-hidden rounded-[4px]"
          >
            {shown.map((n) => (
              <span
                key={n.key}
                className={`h-full ${n.swatch} transition-[flex-grow] duration-[var(--duration-slow)] ease-[var(--ease-smooth-out)]`}
                style={{ flexGrow: split[n.key], flexBasis: 0, minWidth: 3 }}
              />
            ))}
          </div>

          <ul className="mt-4 flex flex-col gap-3">
            {shown.map((n) => (
              <li key={n.key} className="grid grid-cols-[0.625rem_minmax(0,1fr)_auto] items-baseline gap-x-2.5">
                <span aria-hidden className={`size-2.5 translate-y-px rounded-[3px] ${n.swatch}`} />
                <span className="min-w-0">
                  <span className="block text-[13px]">{n.label}</span>
                  <span className="block truncate text-[12px] text-muted-foreground">{n.hint}</span>
                </span>
                <span className="text-right text-[13px] tabular-nums">
                  {formatInr(split[n.key])}
                  <span className="block text-[12px] text-muted-foreground">
                    {formatNumber((split[n.key] / split.total) * 100, 0)}%
                  </span>
                </span>
              </li>
            ))}
          </ul>

          <TrustLine total={rows.length} needsReview={review.needsReview} suggested={review.suggested} />
        </div>
      )}
    </Panel>
  );
}

function TrustLine({ total, needsReview, suggested }: { total: number; needsReview: number; suggested: number }) {
  const sure = total - needsReview - suggested;
  return (
    <div className="mt-auto border-t border-border pt-3">
      <div aria-hidden className="mb-2 flex h-1 gap-[2px] overflow-hidden rounded-full">
        <span className="bg-series" style={{ flexGrow: sure, flexBasis: 0 }} />
        {suggested > 0 && <span className="bg-series/40" style={{ flexGrow: suggested, flexBasis: 0 }} />}
        {needsReview > 0 && <span className="bg-accent" style={{ flexGrow: needsReview, flexBasis: 0 }} />}
      </div>
      <p className="flex flex-wrap items-baseline justify-between gap-x-3 text-[12px] text-muted-foreground tabular-nums">
        <span>
          {sure} of {total} confirmed
          {suggested > 0 && <>, {suggested} best guesses</>}
        </span>
        {needsReview > 0 && (
          <Link href="/dashboard/review" className="text-accent hover:text-accent/80">
            {needsReview} need you
          </Link>
        )}
      </p>
    </div>
  );
}
