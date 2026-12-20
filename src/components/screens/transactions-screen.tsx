'use client';

import { TransactionsView } from '@/components/transactions/transactions-view';
import { useAppStore } from '@/store/use-app-store';
import { Skeleton } from './screen-states';

export function TransactionsScreen() {
  const hydrated = useAppStore((s) => s.hydrated);
  if (!hydrated) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-80" />
        <Skeleton className="h-[480px]" />
      </div>
    );
  }
  return <TransactionsView />;
}
