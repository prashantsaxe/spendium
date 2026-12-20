import { cn } from 'cn';

/** Placeholder at the content's own rough geometry while the store hydrates.
 * A slow linear pulse: it should read as "arriving", not as an alarm. */
export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      aria-hidden
      className={cn(
        'animate-pulse rounded-lg bg-raised [animation-duration:1.6s] motion-reduce:animate-none',
        className,
      )}
    />
  );
}

export function ScreenSkeleton() {
  return (
    <div role="status" aria-label="Loading your statement" className="space-y-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-[104px]" />
        ))}
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <Skeleton className="h-72 lg:col-span-2" />
        <Skeleton className="h-72" />
      </div>
    </div>
  );
}
