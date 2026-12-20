import { cn } from 'cn';
import { formatInrWhole } from '@/lib/format';

/**
 * How a figure moved against the period before: "▲ ₹640", "▼ ₹300", or
 * "new". Nothing without a baseline or when it hardly moved. More spending is
 * plain text, never red (spending is normal here); less is the good-news
 * green.
 */
export function ChangeChip({
  total,
  prev,
  label,
  className,
}: {
  total: number;
  prev: number | null;
  /** What `prev` is a figure for, e.g. "August". */
  label?: string;
  className?: string;
}) {
  if (prev === null) return null;
  if (prev === 0) {
    return total > 0 ? (
      <span className={cn('text-subtle', className)} title={label ? `Nothing in ${label}` : undefined}>
        new
      </span>
    ) : null;
  }
  const diff = total - prev;
  if (Math.round(Math.abs(diff)) === 0) return null;
  const down = diff < 0;
  return (
    <span
      className={cn('tabular-nums', down ? 'text-positive' : 'text-foreground', className)}
      title={`${formatInrWhole(Math.abs(diff))} ${down ? 'less' : 'more'} than ${label ?? 'before'}`}
    >
      {down ? '▼' : '▲'} {formatInrWhole(Math.abs(diff))}
    </span>
  );
}
