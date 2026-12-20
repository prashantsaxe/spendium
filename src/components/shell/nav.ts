import { BookCheck, Inbox, LayoutGrid, Rows3, type LucideIcon } from 'lucide-react';

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Page title shown in the top bar. */
  title: string;
}

export const NAV: NavItem[] = [
  { href: '/dashboard', label: 'Overview', title: 'Overview', icon: LayoutGrid },
  {
    href: '/dashboard/transactions',
    label: 'Transactions',
    title: 'Transactions',
    icon: Rows3,
  },
  { href: '/dashboard/review', label: 'Review', title: 'Review', icon: Inbox },
  { href: '/dashboard/rules', label: 'Rules', title: 'Rules', icon: BookCheck },
];

/** Exact match for Overview (it's the prefix of every other route). */
export function activeNavIndex(pathname: string): number {
  return NAV.findIndex((item) =>
    item.href === '/dashboard'
      ? pathname === '/dashboard'
      : pathname.startsWith(item.href),
  );
}
