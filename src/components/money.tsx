import { cn } from 'cn';

const fmt = (value: number) =>
  Math.abs(value).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

/**
 * An amount the ledger way: rupees at full strength, paise quieter, credits
 * signed and green. Debits carry no sign or color (spending is normal).
 * Formatting only; amounts are computed elsewhere.
 */
export function Money({
  amount,
  type = 'debit',
  className,
}: {
  amount: number;
  type?: 'debit' | 'credit';
  className?: string;
}) {
  const [rupees, paise] = fmt(amount).split('.');
  const credit = type === 'credit';
  return (
    <span className={cn('tabular-nums whitespace-nowrap', credit && 'text-positive', className)}>
      {credit ? '+' : ''}₹{rupees}
      <span className={cn(credit ? 'text-positive/60' : 'text-subtle')}>.{paise}</span>
    </span>
  );
}
