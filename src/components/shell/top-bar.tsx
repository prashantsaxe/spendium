'use client';

import { MessageSquareText, Upload } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from 'cn';
import { Button } from '@/components/ui/button';
import { AccountMenu } from './app-rail';
import { LogoMark } from './logo';
import { NAV, activeNavIndex } from './nav';
import { RangeControl } from './range-control';

/**
 * Sticky page header. Left: the page title in the display serif. Right: the
 * period every number is scoped to, upload, and (when the dock is closed)
 * a way back to the copilot. The review count lives on the rail and in the
 * Review screen, not here; the header stays a header.
 */
export function TopBar({
  email,
  reviewCount,
  copilotVisible,
  onOpenCopilot,
  onUpload,
}: {
  email: string;
  reviewCount: number;
  copilotVisible: boolean;
  onOpenCopilot: () => void;
  onUpload: () => void;
}) {
  const pathname = usePathname();
  const item = NAV[activeNavIndex(pathname)];
  const title = item?.title ?? 'Spendium';
  const onReview = pathname.startsWith('/dashboard/review');

  return (
    <header className="sticky top-0 z-20 border-b border-border bg-background/95 backdrop-blur-md supports-[backdrop-filter]:bg-background/90">
      <div className="mx-auto flex h-14 max-w-[1180px] items-center gap-3 px-4 sm:px-6 lg:h-16 lg:px-8">
        <Link href="/dashboard" aria-label="Spendium home" className="lg:hidden">
          <LogoMark />
        </Link>
        <h1 className="page-title min-w-0 truncate text-[21px] leading-none lg:text-[26px]">
          {title}
        </h1>

        {reviewCount > 0 && !onReview && (
          <Link
            href="/dashboard/review"
            className="pressable ml-1 hidden h-6 items-center gap-1.5 rounded-full bg-accent-soft px-2.5 text-[12px] font-medium text-accent transition-colors hover:bg-accent/20 sm:inline-flex"
          >
            <span className="size-1.5 rounded-full bg-accent" aria-hidden />
            <span className="tabular-nums">{reviewCount}</span> to review
          </Link>
        )}

        <div className="ml-auto flex items-center gap-2">
          <RangeControl compact />
          <Button
            variant="outline"
            size="default"
            onClick={onUpload}
            aria-label="Upload statement"
            className="size-8 border-border bg-surface px-0 sm:w-auto sm:px-2.5"
          >
            <Upload strokeWidth={1.6} />
            <span className="hidden sm:inline">Upload</span>
          </Button>
          <Button
            variant="outline"
            size="icon"
            onClick={onOpenCopilot}
            aria-label="Open copilot"
            className={cn(
              'hidden border-border bg-surface',
              !copilotVisible && 'lg:inline-flex',
            )}
          >
            <MessageSquareText strokeWidth={1.6} />
          </Button>
          <div className="lg:hidden">
            <AccountMenu email={email} side="bottom" />
          </div>
        </div>
      </div>
    </header>
  );
}
