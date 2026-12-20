import { cn } from 'cn';

/** The Spendium mark: three ledger rulings, the last one short and in brass,
 * an entry being written. Not a letter in a square. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden
      className={cn('size-5', className)}
    >
      <rect
        x="2.75"
        y="2.75"
        width="14.5"
        height="14.5"
        rx="4"
        stroke="currentColor"
        strokeOpacity="0.35"
        strokeWidth="1.5"
      />
      <path
        d="M6.5 7.5h7M6.5 10.25h7"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <path
        d="M6.5 13h3.5"
        stroke="var(--brass)"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function Wordmark({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        'font-display text-[19px] leading-none tracking-[-0.01em]',
        className,
      )}
      style={{ fontVariationSettings: '"opsz" 36' }}
    >
      Spendium
    </span>
  );
}
