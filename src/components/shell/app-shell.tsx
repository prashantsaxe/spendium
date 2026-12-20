'use client';

import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { cn } from 'cn';
import { UploadDialog } from '@/components/upload-dialog';
import { DESKTOP_QUERY, useMediaQuery, useMounted } from '@/hooks/use-media-query';
import { reviewCounts } from '@/lib/dashboard';
import { useAppStore } from '@/store/use-app-store';
import { useChatStore } from '@/store/use-chat-store';
import { useDashboardStore } from '@/store/use-dashboard-store';
import { AppRail } from './app-rail';
import { CopilotPanel } from './copilot-panel';
import { MobileTabs } from './mobile-tabs';
import { TopBar } from './top-bar';

/**
 * The app frame: rail | page | copilot dock on desktop; top bar + bottom
 * tabs + copilot sheet on mobile. Pages render inside `children` and read
 * everything from the Zustand store, which the dashboard layout hydrates
 * once, so moving between routes never refetches or resets data.
 */
export function AppShell({
  email,
  children,
}: {
  email: string;
  children: React.ReactNode;
}) {
  const isDesktop = useMediaQuery(DESKTOP_QUERY, true);
  const mounted = useMounted();
  const persistedDockOpen = useDashboardStore((s) => s.copilotOpen);
  const setCopilotOpen = useDashboardStore((s) => s.setCopilotOpen);
  // Persisted state is only trusted after mount (no hydration mismatch).
  const dockOpen = mounted ? persistedDockOpen : true;
  // The mobile sheet belongs to the route it was opened on: navigating
  // (e.g. "View in Transactions") closes it with no extra effect.
  const pathname = usePathname();
  const [sheetPath, setSheetPath] = useState<string | null>(null);
  const sheetOpen = sheetPath === pathname;
  const setSheetOpen = useCallback(
    (open: boolean) => setSheetPath(open ? pathname : null),
    [pathname],
  );
  const [uploadOpen, setUploadOpen] = useState(false);

  const transactions = useAppStore((s) => s.transactions);
  const rules = useAppStore((s) => s.rules);
  const reviewCount = useMemo(
    () => reviewCounts(transactions, rules).needsReview,
    [transactions, rules],
  );

  const openCopilot = useCallback(() => {
    if (isDesktop) setCopilotOpen(true);
    else setSheetOpen(true);
  }, [isDesktop, setCopilotOpen, setSheetOpen]);

  // A row's "ask about this" prefill must land somewhere visible.
  useEffect(
    () =>
      useChatStore.subscribe((state, prev) => {
        if (state.pendingPrompt !== null && prev.pendingPrompt === null) {
          openCopilot();
        }
      }),
    [openCopilot],
  );

  return (
    <div className="min-h-dvh">
      <AppRail email={email} reviewCount={reviewCount} />

      <div
        className={cn(
          'flex min-h-dvh flex-col lg:pl-14',
          dockOpen && 'lg:pr-[380px]',
        )}
      >
        <TopBar
          email={email}
          reviewCount={reviewCount}
          copilotVisible={dockOpen}
          onOpenCopilot={openCopilot}
          onUpload={() => setUploadOpen(true)}
        />
        <main className="mx-auto w-full max-w-[1180px] flex-1 px-4 pt-6 pb-28 sm:px-6 lg:px-8 lg:pt-8 lg:pb-12">
          {children}
        </main>
      </div>

      <CopilotPanel
        isDesktop={isDesktop}
        dockOpen={dockOpen}
        sheetOpen={sheetOpen}
        onCloseDock={() => setCopilotOpen(false)}
        onCloseSheet={() => setSheetOpen(false)}
      />
      <MobileTabs reviewCount={reviewCount} onOpenCopilot={openCopilot} />
      <UploadDialog open={uploadOpen} onOpenChange={setUploadOpen} />
    </div>
  );
}
