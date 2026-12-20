'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';

/**
 * Catches runtime errors anywhere below the root layout, including the
 * dashboard layout's database reads, so one failing query shows a recoverable
 * message instead of a blank crashed site.
 */
export default function AppError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  const router = useRouter();

  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center gap-4 px-6 text-center">
      <h1 className="font-display text-2xl">Something went wrong</h1>
      <p className="text-sm text-muted-foreground">
        We couldn&apos;t load your data. Your transactions are safe. Try again,
        and if it keeps happening, check back in a few minutes.
      </p>
      {error.digest && (
        <p className="text-xs text-muted-foreground/70">Ref: {error.digest}</p>
      )}
      <div className="flex gap-2">
        <Button onClick={() => retry()}>Try again</Button>
        <Button variant="outline" onClick={() => router.push('/')}>
          Go home
        </Button>
      </div>
    </main>
  );
}
