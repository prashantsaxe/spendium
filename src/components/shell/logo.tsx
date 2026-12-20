import { cn } from 'cn';

/** Minimal Spendium mark: three clean lines, the last in emerald. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden
      className={cn('size-5', className)}
    >
      <path
        d="M4.5 7.5h15M4.5 12h15"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M4.5 16.5h8"
        stroke="var(--brass)"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function Wordmark({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        'font-display text-[19px] leading-none tracking-[-0.025em]',
        className,
      )}
      style={{ fontVariationSettings: '"opsz" 36, "SOFT" 40', fontWeight: 500 }}
    >
      Spendium
    </span>
  );
}
