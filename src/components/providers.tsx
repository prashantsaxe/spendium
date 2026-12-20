'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MotionConfig } from 'framer-motion';
import { useState } from 'react';
import { Toast } from '@base-ui/react/toast';
import { Toaster } from '@/components/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';
import { toastManager } from '@/lib/toast';

export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { retry: 1, staleTime: 30_000 },
        },
      }),
  );

  return (
    <QueryClientProvider client={queryClient}>
      {/* All framer-motion animations honour prefers-reduced-motion. */}
      <MotionConfig reducedMotion="user">
        <Toast.Provider toastManager={toastManager} limit={3}>
          <TooltipProvider>{children}</TooltipProvider>
          <Toaster />
        </Toast.Provider>
      </MotionConfig>
    </QueryClientProvider>
  );
}
