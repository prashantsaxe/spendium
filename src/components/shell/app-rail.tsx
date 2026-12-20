'use client';

import { LogOut } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useMutation } from '@tanstack/react-query';
import { cn } from 'cn';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { authClient } from '@/lib/auth-client';
import { LogoMark } from './logo';
import { NAV, activeNavIndex } from './nav';

const ITEM = 40; // px, icon button size
const GAP = 4; // px, between items

/**
 * Desktop navigation: a 56px icon rail. Four destinations don't need a
 * 240px sidebar; the room goes to the ledger instead.
 *
 * The active marker is ONE brass hairline that travels between items on a
 * compositor-only transform, rather than a shared-layout animation (those
 * run on the main thread and stutter during route loads).
 */
export function AppRail({
  email,
  reviewCount,
}: {
  email: string;
  reviewCount: number;
}) {
  const pathname = usePathname();
  const active = activeNavIndex(pathname);

  return (
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-14 flex-col items-center border-r border-border bg-background py-4 lg:flex">
      <Link
        href="/dashboard"
        aria-label="Spendium home"
        className="mb-6 grid size-10 place-items-center rounded-md text-foreground"
      >
        <LogoMark />
      </Link>

      <nav aria-label="Main" className="relative flex-1">
        <span
          aria-hidden
          className={cn(
            'absolute top-0 -left-2 h-5 w-0.5 rounded-full bg-accent transition-[translate,opacity] duration-250 ease-smooth',
            active < 0 && 'opacity-0',
          )}
          style={{
            translate: `0 ${Math.max(active, 0) * (ITEM + GAP) + (ITEM - 20) / 2}px`,
          }}
        />
        <ul className="flex flex-col" style={{ gap: GAP }}>
          {NAV.map((item, index) => {
            const Icon = item.icon;
            const isActive = index === active;
            const badge = item.href === '/dashboard/review' ? reviewCount : 0;
            return (
              <li key={item.href}>
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <Link
                        href={item.href}
                        aria-label={
                          badge > 0 ? `${item.label}, ${badge} to review` : item.label
                        }
                        aria-current={isActive ? 'page' : undefined}
                        className={cn(
                          'pressable relative grid size-10 place-items-center rounded-md transition-[background-color,color] duration-150',
                          isActive
                            ? 'bg-raised text-foreground'
                            : 'text-muted-foreground hover:bg-raised/60 hover:text-foreground',
                        )}
                      />
                    }
                  >
                    <Icon className="size-[18px]" strokeWidth={1.6} />
                    {badge > 0 && (
                      <span className="absolute top-1 right-1 grid h-3.5 min-w-3.5 place-items-center rounded-full bg-accent px-1 text-[9px] leading-none font-semibold text-accent-foreground tabular-nums">
                        {badge > 99 ? '99+' : badge}
                      </span>
                    )}
                  </TooltipTrigger>
                  <TooltipContent side="right" sideOffset={10}>
                    {item.label}
                  </TooltipContent>
                </Tooltip>
              </li>
            );
          })}
        </ul>
      </nav>

      <AccountMenu email={email} />
    </aside>
  );
}

export function AccountMenu({
  email,
  side = 'right',
}: {
  email: string;
  side?: 'right' | 'bottom';
}) {
  const router = useRouter();
  const signOut = useMutation({
    mutationFn: async () => {
      const result = await authClient.signOut();
      if (result.error) throw new Error(result.error.message ?? 'Sign out failed');
    },
    onSuccess: () => {
      router.push('/sign-in');
      router.refresh();
    },
  });
  const initial = email.trim().charAt(0).toUpperCase() || '?';

  return (
    <Popover>
      <PopoverTrigger
        aria-label="Account"
        className="pressable grid size-8 place-items-center rounded-full border border-border-strong bg-raised text-[12px] font-medium text-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        {initial}
      </PopoverTrigger>
      <PopoverContent side={side} align="end" sideOffset={side === 'right' ? 12 : 8} className="w-64 gap-1 p-1.5">
        <div className="px-2 pt-1.5 pb-2">
          <p className="text-[12px] text-muted-foreground">Signed in as</p>
          <p className="truncate text-[13px]" title={email}>
            {email}
          </p>
        </div>
        <div className="h-px bg-border" />
        <button
          type="button"
          onClick={() => signOut.mutate()}
          disabled={signOut.isPending}
          className="flex h-8 items-center gap-2 rounded-md px-2 text-left text-[13px] text-muted-foreground transition-colors hover:bg-raised hover:text-foreground disabled:opacity-50"
        >
          <LogOut className="size-4" strokeWidth={1.6} />
          {signOut.isPending ? 'Signing out…' : 'Sign out'}
        </button>
        {signOut.isError && (
          <p className="px-2 pb-1 text-[12px] text-negative">
            {signOut.error.message}
          </p>
        )}
      </PopoverContent>
    </Popover>
  );
}
