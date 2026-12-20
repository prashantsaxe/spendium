'use client';

import { useMemo, useState } from 'react';
import { cn } from 'cn';
import { CategoryTile } from '@/components/category-label';
import { CATEGORY_COLORS, type CategoryType } from '@/lib/categories';
import { computeCategoryBreakdown } from '@/lib/dashboard';
import { formatInrWhole, formatNumber } from '@/lib/format';
import { useBaselineRows, useDateFilteredRows } from '@/store/use-dashboard-store';
import { CategorySheet } from './category-sheet';
import { ChangeChip } from './change-chip';
import { Panel, PanelEmpty } from './panel';

/** Rows shown before "Show more"; the strip above gives these their own colour. */
const VISIBLE = 6;
const REST = 'rest';

/**
 * Where it went: a composition strip (the whole month in one glance) over a
 * ranked list. Each row says how much, how many payments, which vendors drove
 * it and how it moved against the period before. Clicking a row opens
 * everything behind it in a sheet. The strip and the rows highlight each
 * other on hover.
 */
export function CategoryRanking({ className }: { className?: string }) {
  const rows = useDateFilteredRows();
  const baseline = useBaselineRows();
  const slices = useMemo(
    () => computeCategoryBreakdown(rows, baseline?.rows),
    [rows, baseline],
  );
  const [expanded, setExpanded] = useState(false);
  const [hover, setHover] = useState<CategoryType | typeof REST | null>(null);
  // `selected` outlives `open` so the sheet keeps its content while it slides out.
  const [selected, setSelected] = useState<CategoryType | null>(null);
  const [open, setOpen] = useState(false);

  const head = slices.slice(0, VISIBLE);
  const tail = slices.slice(VISIBLE);
  const restTotal = tail.reduce((sum, s) => sum + s.total, 0);
  const choose = (category: CategoryType) => {
    setSelected(category);
    setOpen(true);
  };

  return (
    <Panel
      title="Where it went"
      className={className}
      action={
        baseline && <span className="text-[12px] text-muted-foreground">vs {baseline.label}</span>
      }
    >
      {slices.length === 0 ? (
        <PanelEmpty>No spending in this range.</PanelEmpty>
      ) : (
        <>
          <div
            aria-hidden
            className="mb-3 flex h-2 gap-[2px] overflow-hidden rounded-[4px]"
            onMouseLeave={() => setHover(null)}
          >
            {head.map((slice) => (
              <span
                key={slice.category}
                onMouseEnter={() => setHover(slice.category)}
                className="h-full transition-[flex-grow,opacity] duration-[var(--duration-slow)] ease-[var(--ease-smooth-out)]"
                style={{
                  flexGrow: slice.total,
                  flexBasis: 0,
                  minWidth: 3,
                  background: CATEGORY_COLORS[slice.category],
                  opacity: hover === null || hover === slice.category ? 1 : 0.35,
                }}
              />
            ))}
            {restTotal > 0 && (
              <span
                onMouseEnter={() => setHover(REST)}
                className="h-full bg-border-strong transition-[flex-grow,opacity] duration-[var(--duration-slow)] ease-[var(--ease-smooth-out)]"
                style={{
                  flexGrow: restTotal,
                  flexBasis: 0,
                  minWidth: 3,
                  opacity: hover === null || hover === REST ? 1 : 0.35,
                }}
              />
            )}
          </div>

          <ol className="-mx-2 flex flex-col" onMouseLeave={() => setHover(null)}>
            {head.map((slice) => (
              <li key={slice.category}>
                <Row
                  slice={slice}
                  label={baseline?.label}
                  active={hover === slice.category}
                  onHover={() => setHover(slice.category)}
                  onOpen={() => choose(slice.category)}
                />
              </li>
            ))}
          </ol>

          {tail.length > 0 && (
            <>
              <div
                className={cn(
                  'grid transition-[grid-template-rows] duration-[var(--duration-fast)] ease-[var(--ease-smooth-out)] motion-reduce:transition-none',
                  expanded ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]',
                )}
              >
                <ol
                  inert={!expanded}
                  className="-mx-2 flex min-h-0 flex-col overflow-hidden"
                  onMouseLeave={() => setHover(null)}
                >
                  {tail.map((slice) => (
                    <li key={slice.category}>
                      <Row
                        slice={slice}
                        label={baseline?.label}
                        active={false}
                        onHover={() => setHover(REST)}
                        onOpen={() => choose(slice.category)}
                      />
                    </li>
                  ))}
                </ol>
              </div>
              <button
                type="button"
                onClick={() => setExpanded((v) => !v)}
                aria-expanded={expanded}
                className="mt-2 self-start rounded-md px-2 py-1 text-[13px] text-muted-foreground transition-colors hover:text-foreground"
              >
                {expanded ? 'Show less' : `Show ${tail.length} more`}
              </button>
            </>
          )}
        </>
      )}

      <CategorySheet
        category={selected}
        open={open}
        onOpenChange={setOpen}
        slice={slices.find((s) => s.category === selected) ?? null}
        baselineLabel={baseline?.label}
      />
    </Panel>
  );
}

function Row({
  slice,
  label,
  active,
  onHover,
  onOpen,
}: {
  slice: ReturnType<typeof computeCategoryBreakdown>[number];
  label?: string;
  active: boolean;
  onHover: () => void;
  onOpen: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onOpen}
      onMouseEnter={onHover}
      onFocus={onHover}
      className={cn(
        'group grid w-full grid-cols-[2rem_minmax(0,1fr)_auto] cursor-pointer items-center gap-x-3 rounded-md px-2 py-2.5 text-left transition-colors duration-[var(--duration-quick)] hover:bg-raised',
        active && 'bg-raised',
      )}
    >
      <CategoryTile category={slice.category} />
      <span className="min-w-0">
        <span className="block truncate text-[13px]">{slice.category}</span>
        <span className="block truncate text-[12px] text-muted-foreground">
          {slice.count} payment{slice.count === 1 ? '' : 's'}
          {slice.topVendors.length > 0 && <> · {slice.topVendors.join(', ')}</>}
        </span>
      </span>
      <span className="text-right">
        <span className="block text-[13px] tabular-nums">{formatInrWhole(slice.total)}</span>
        <span className="flex items-baseline justify-end gap-2 text-[12px] text-muted-foreground tabular-nums">
          <ChangeChip total={slice.total} prev={slice.prevTotal} label={label} />
          <span>
            {slice.share < 0.001
              ? '<0.1%'
              : `${formatNumber(slice.share * 100, slice.share < 0.1 ? 1 : 0)}%`}
          </span>
        </span>
      </span>
    </button>
  );
}
