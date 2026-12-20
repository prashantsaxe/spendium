'use client';

import { useMemo } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { compactInr, niceTicks } from '@/lib/chart-scale';
import { bucketOf, computeSpendPace, type PacePoint, type SpendPace as Pace } from '@/lib/dashboard';
import { formatDay, formatFullDay, formatInr } from '@/lib/format';
import { countedRows } from '@/lib/settlements';
import { useAppStore } from '@/store/use-app-store';
import { effectiveDateRange, useDashboardStore } from '@/store/use-dashboard-store';
import { Panel, PanelEmpty, useOpenInLedger } from './panel';

const TICK = { fill: 'var(--text-subtle)', fontSize: 11 } as const;
const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const monthName = (iso: string) => MONTHS[Number(iso.slice(5, 7)) - 1] ?? iso.slice(0, 7);

/**
 * The page's main question, "am I doing okay?", as a running total against
 * the period before. Above the dashed line is faster than usual, below is
 * slower: no legend needed. Being ahead of pace never turns red (spending is
 * never red here); being behind it is the one good-news green.
 */
export function SpendPace({ className }: { className?: string }) {
  const transactions = useAppStore((s) => s.transactions);
  const dateMode = useDashboardStore((s) => s.dateMode);
  const customRange = useDashboardStore((s) => s.customRange);
  const monthFilter = useDashboardStore((s) => s.monthFilter);
  const counted = useMemo(() => countedRows(transactions), [transactions]);
  const pace = useMemo(
    () => computeSpendPace(counted, effectiveDateRange({ dateMode, customRange }, monthFilter)),
    [counted, dateMode, customRange, monthFilter],
  );
  const open = useOpenInLedger();
  // Clicking a day on the line opens what was spent on it.
  const openDay = (date: string) => {
    const ids = counted.filter((r) => r.date === date && bucketOf(r) === 'spent').map((r) => r.id);
    if (ids.length > 0) open.ids(ids, `spent on ${formatDay(date)}`);
  };

  const names = pace && periodNames(pace);

  return (
    <Panel
      className={className}
      title="Spending pace"
      action={names && <Legend current={names.current} baseline={pace?.baselineWindow ? names.baseline : null} />}
    >
      {!pace || !names ? (
        <PanelEmpty>No spending in this range.</PanelEmpty>
      ) : (
        <>
          <Headline pace={pace} names={names} />
          <PaceChart pace={pace} names={names} onDay={openDay} />
        </>
      )}
    </Panel>
  );
}

interface Names {
  current: string;
  baseline: string;
}

function periodNames(pace: Pace): Names {
  if (pace.baselineKind === 'month') {
    return {
      current: monthName(pace.window.from),
      baseline: monthName(pace.baselineWindow?.from ?? previousMonthIso(pace.window.from)),
    };
  }
  return { current: 'This range', baseline: `the ${pace.totalDays} days before` };
}

function previousMonthIso(from: string): string {
  const d = new Date(`${from}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() - 1);
  return d.toISOString().slice(0, 10);
}

function Headline({ pace, names }: { pace: Pace; names: Names }) {
  const complete = pace.projected === null;
  const compareTo = complete ? pace.baselineTotal : pace.baselineByNow;
  const [whole, paise] = formatInr(pace.spent).split('.');
  const label = pace.baselineKind === 'month' ? names.current : 'this range';

  const comparison =
    compareTo === null ? null : (
      <Comparison
        diff={pace.spent - compareTo}
        against={complete ? `${names.baseline} (${compactInr(compareTo)})` : `${names.baseline} by this day`}
      />
    );
  const projection = pace.projected !== null && (
    <>
      on track for about <span className="text-foreground">{compactInr(pace.projected)}</span> by{' '}
      {formatDay(pace.window.to)}
    </>
  );
  const missing =
    pace.baselineKind === 'month'
      ? <>upload {names.baseline}&rsquo;s statement to compare</>
      : <>no earlier data to compare against</>;

  return (
    <div className="mb-4">
      <p className="figure text-[26px] leading-none lg:text-[30px]">
        {whole}
        {paise && <span className="text-[0.55em] text-subtle">.{paise}</span>}
        <span className="ml-2 font-sans text-[13px] text-muted-foreground">
          {complete ? `spent in ${label}` : `spent by ${formatDay(pace.asOf)}`}
        </span>
      </p>
      <p className="mt-2 text-[13px] text-muted-foreground tabular-nums first-letter:uppercase">
        {comparison ?? projection ?? missing}
        {comparison && projection && <> · {projection}</>}
        {!comparison && projection && <> · {missing}</>}
      </p>
    </div>
  );
}

function Comparison({ diff, against }: { diff: number; against: string }) {
  if (Math.abs(diff) < 1) return <>Level with {against}</>;
  const less = diff < 0;
  return (
    <>
      <span className={less ? 'text-positive' : 'text-foreground'}>
        {compactInr(Math.abs(diff))} {less ? 'less' : 'more'}
      </span>{' '}
      than {against}
    </>
  );
}

function Legend({ current, baseline }: { current: string; baseline: string | null }) {
  return (
    <div className="flex items-center gap-3 text-[12px] text-muted-foreground">
      <span className="flex items-center gap-1.5">
        <svg width="14" height="2" aria-hidden>
          <line x1="0" y1="1" x2="14" y2="1" stroke="var(--series)" strokeWidth="2" />
        </svg>
        {current}
      </span>
      {baseline && (
        <span className="flex items-center gap-1.5">
          <svg width="14" height="2" aria-hidden>
            <line x1="0" y1="1" x2="14" y2="1" stroke="var(--text-subtle)" strokeWidth="1.5" strokeDasharray="3 2" />
          </svg>
          <span className="first-letter:uppercase">{baseline}</span>
        </span>
      )}
    </div>
  );
}

function PaceChart({ pace, names, onDay }: { pace: Pace; names: Names; onDay: (date: string) => void }) {
  let max = 0;
  for (const p of pace.points) {
    max = Math.max(max, p.current ?? 0, p.baseline ?? 0, p.projection ?? 0);
  }
  const ticks = niceTicks(max);
  const today = pace.points[pace.elapsed - 1];

  return (
    <div className="h-56 lg:h-64">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart
          data={pace.points}
          margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
          style={{ cursor: 'pointer' }}
          onClick={(state) => {
            const i = indexOf(state?.activeTooltipIndex);
            const point = i === null ? undefined : pace.points[i];
            if (point && point.current !== null) onDay(point.date);
          }}
        >
          <CartesianGrid vertical={false} stroke="var(--border)" strokeOpacity={0.6} />
          <XAxis
            dataKey="date"
            tickFormatter={formatDay}
            tick={TICK}
            tickLine={false}
            axisLine={false}
            minTickGap={28}
            interval="preserveStartEnd"
          />
          <YAxis
            ticks={ticks}
            domain={[0, ticks[ticks.length - 1]!]}
            tickFormatter={compactInr}
            tick={TICK}
            tickLine={false}
            axisLine={false}
            width={44}
          />
          <Tooltip
            cursor={{ stroke: 'var(--border-strong)' }}
            content={<PaceTooltip names={names} />}
            isAnimationActive={false}
          />
          <Line
            dataKey="baseline"
            type="linear"
            stroke="var(--text-subtle)"
            strokeWidth={1.5}
            strokeDasharray="4 3"
            dot={false}
            activeDot={false}
            isAnimationActive={false}
          />
          <Line
            dataKey="projection"
            type="linear"
            stroke="var(--series)"
            strokeOpacity={0.55}
            strokeWidth={1.5}
            strokeDasharray="1 4"
            strokeLinecap="round"
            dot={false}
            activeDot={false}
            isAnimationActive={false}
          />
          <Line
            dataKey="current"
            type="linear"
            stroke="var(--series)"
            strokeWidth={2}
            dot={(props: { cx?: number; cy?: number; index?: number }) =>
              props.index === pace.elapsed - 1 && today && props.cx != null && props.cy != null ? (
                <circle
                  key="today"
                  cx={props.cx}
                  cy={props.cy}
                  r={4}
                  fill="var(--series)"
                  stroke="var(--surface)"
                  strokeWidth={2}
                />
              ) : (
                <g key={props.index} />
              )
            }
            activeDot={{ r: 4, fill: 'var(--series)', stroke: 'var(--surface)', strokeWidth: 2 }}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Recharts 3 reports the hovered index as a string (or null). */
function indexOf(value: unknown): number | null {
  const n = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN;
  return Number.isInteger(n) ? n : null;
}

function PaceTooltip({
  active,
  payload,
  names,
}: {
  active?: boolean;
  payload?: Array<{ payload?: PacePoint }>;
  names: Names;
}) {
  const point = active ? payload?.[0]?.payload : undefined;
  if (!point) return null;
  const rows: Array<[string, number]> = [];
  if (point.current !== null) rows.push([names.current, point.current]);
  else if (point.projection !== null) rows.push(['At this pace', point.projection]);
  if (point.baseline !== null) rows.push([names.baseline, point.baseline]);
  return (
    <div className="rounded-md border border-border-strong bg-popover px-3 py-2 shadow-[var(--shadow-float)]">
      <p className="text-[12px] text-muted-foreground">
        {formatFullDay(point.date)} · day {point.day}
      </p>
      {rows.map(([label, value]) => (
        <p key={label} className="mt-0.5 flex justify-between gap-4 text-[13px] tabular-nums">
          <span className="text-muted-foreground first-letter:uppercase">{label}</span>
          {formatInr(value)}
        </p>
      ))}
    </div>
  );
}
