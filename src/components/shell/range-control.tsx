'use client';

import { CalendarRange, Check, ChevronDown } from 'lucide-react';
import { useMemo, useState } from 'react';
import { cn } from 'cn';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { formatDay, formatMonthLabel } from '@/lib/format';
import { useAppStore } from '@/store/use-app-store';
import { effectiveDateRange, useDashboardStore } from '@/store/use-dashboard-store';

/** The period every number on screen is computed over: full statement, one
 * month, or a custom range (e.g. a trip). One control, in the top bar, so the
 * scope is never ambiguous. Writes only the dashboard store. */
export function RangeControl({ compact = false }: { compact?: boolean }) {
  const transactions = useAppStore((s) => s.transactions);
  const dateMode = useDashboardStore((s) => s.dateMode);
  const customRange = useDashboardStore((s) => s.customRange);
  const monthFilter = useDashboardStore((s) => s.monthFilter);
  const setDateMode = useDashboardStore((s) => s.setDateMode);
  const setCustomDate = useDashboardStore((s) => s.setCustomDate);
  const setMonthFilter = useDashboardStore((s) => s.setMonthFilter);
  const [open, setOpen] = useState(false);

  const months = useMemo(() => {
    const set = new Set<string>();
    for (const t of transactions) set.add(t.date.slice(0, 7));
    return [...set].sort((a, b) => b.localeCompare(a));
  }, [transactions]);

  const range = effectiveDateRange({ dateMode, customRange }, monthFilter);
  const label =
    dateMode === 'custom'
      ? range
        ? `${formatDay(range.from)} – ${formatDay(range.to)}`
        : 'Custom range'
      : monthFilter
        ? formatMonthLabel(monthFilter)
        : 'Full statement';

  const invalid =
    dateMode === 'custom' &&
    customRange.from !== '' &&
    customRange.to !== '' &&
    customRange.from > customRange.to;

  const pickFull = () => {
    setDateMode('full');
    setMonthFilter(null);
    setOpen(false);
  };
  const pickMonth = (ym: string) => {
    setDateMode('full');
    setMonthFilter(ym);
    setOpen(false);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        className={cn(
          'pressable inline-flex h-8 items-center gap-2 rounded-md border border-border bg-surface px-2.5 text-[13px] text-foreground outline-none transition-[background-color,border-color] duration-150 hover:border-border-strong focus-visible:ring-3 focus-visible:ring-ring/50 aria-expanded:border-border-strong aria-expanded:bg-raised',
        )}
      >
        <CalendarRange className="size-4 text-muted-foreground" strokeWidth={1.6} />
        <span className={cn('tabular-nums', compact && 'max-w-[9.5rem] truncate')}>
          {label}
        </span>
        <ChevronDown className="size-3.5 text-muted-foreground" strokeWidth={1.8} />
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 gap-0 p-1.5">
        <Option active={dateMode === 'full' && !monthFilter} onClick={pickFull}>
          Full statement
        </Option>
        {months.length > 0 && (
          <>
            <p className="px-2 pt-2.5 pb-1 text-[12px] text-subtle">Month</p>
            {months.map((ym) => (
              <Option
                key={ym}
                active={dateMode === 'full' && monthFilter === ym}
                onClick={() => pickMonth(ym)}
              >
                {formatMonthLabel(ym)}
              </Option>
            ))}
          </>
        )}
        <div className="my-1.5 h-px bg-border" />
        <Option active={dateMode === 'custom'} onClick={() => setDateMode('custom')}>
          Custom range
        </Option>
        {dateMode === 'custom' && (
          <div className="grid grid-cols-2 gap-2 px-2 pt-1 pb-2">
            <DateField
              label="From"
              value={customRange.from}
              onChange={(v) => setCustomDate('from', v)}
            />
            <DateField
              label="To"
              value={customRange.to}
              onChange={(v) => setCustomDate('to', v)}
            />
            {invalid && (
              <p className="col-span-2 text-[12px] text-negative">
                The start date is after the end date.
              </p>
            )}
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}

function Option({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        'flex h-8 w-full items-center justify-between rounded-md px-2 text-left text-[13px] transition-colors duration-100',
        active ? 'text-foreground' : 'text-muted-foreground hover:bg-raised hover:text-foreground',
      )}
    >
      {children}
      {active && <Check className="size-3.5 text-accent" strokeWidth={2} />}
    </button>
  );
}

function DateField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="flex flex-col gap-1 text-[12px] text-muted-foreground">
      {label}
      <input
        type="date"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-8 w-full rounded-md border border-border-strong bg-background px-2 text-[12px] text-foreground tabular-nums outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40"
      />
    </label>
  );
}
