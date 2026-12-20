'use client';

import { MessageSquareText } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from 'cn';
import { NAV, activeNavIndex } from './nav';

/** Mobile navigation: a bottom tab bar (thumb reach), with the copilot as a
 * fifth tab that opens the sheet instead of navigating. */
export function MobileTabs({
  reviewCount,
  onOpenCopilot,
}: {
  reviewCount: number;
  onOpenCopilot: () => void;
}) {
  const pathname = usePathname();
  const active = activeNavIndex(pathname);
  const itemClass =
    'pressable relative flex flex-1 flex-col items-center justify-center gap-1 text-[11px] transition-colors duration-150';

  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-background/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden"
    >
      <ul className="flex h-16">
        {NAV.map((item, index) => {
          const Icon = item.icon;
          const isActive = index === active;
          const badge = item.href === '/dashboard/review' ? reviewCount : 0;
          return (
            <li key={item.href} className="flex flex-1">
              <Link
                href={item.href}
                aria-current={isActive ? 'page' : undefined}
                className={cn(
                  itemClass,
                  isActive ? 'text-foreground' : 'text-muted-foreground',
                )}
              >
                <span className="relative">
                  <Icon className="size-5" strokeWidth={1.6} />
                  {badge > 0 && (
                    <span className="absolute -top-1 -right-2 grid h-3.5 min-w-3.5 place-items-center rounded-full bg-accent px-1 text-[9px] leading-none font-semibold text-accent-foreground tabular-nums">
                      {badge > 99 ? '99+' : badge}
                    </span>
                  )}
                </span>
                {item.label}
                {isActive && (
                  <span
                    aria-hidden
                    className="absolute top-0 h-0.5 w-6 rounded-full bg-accent"
                  />
                )}
              </Link>
            </li>
          );
        })}
        <li className="flex flex-1">
          <button
            type="button"
            onClick={onOpenCopilot}
            className={cn(itemClass, 'text-muted-foreground')}
          >
            <MessageSquareText className="size-5" strokeWidth={1.6} />
            Copilot
          </button>
        </li>
      </ul>
    </nav>
  );
}
