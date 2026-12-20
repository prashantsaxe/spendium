export type CategoryType =
  | 'Food & Grocery'
  | 'Daily Expenses'
  | 'Clothing & Apparel'
  | 'General Shopping & Electronics'
  | 'Travel & Trips'
  | 'Transport'
  | 'Medical'
  | 'Subscriptions & Utilities'
  | 'Trading & Investments'
  | 'Peer Transfers'
  | 'Bank Charges'
  | 'Income'
  | 'Refund'
  | 'Other'
  | 'Unknown';

export const CATEGORIES: CategoryType[] = [
  'Food & Grocery',
  'Daily Expenses',
  'Clothing & Apparel',
  'General Shopping & Electronics',
  'Travel & Trips',
  'Transport',
  'Medical',
  'Subscriptions & Utilities',
  'Trading & Investments',
  'Peer Transfers',
  'Bank Charges',
  'Income',
  'Refund',
  'Other',
  'Unknown',
];

/** UI palette — display colors for category dots, chart segments and thin
 * bars only, never large fills. Defined once here and reused by chart,
 * table, chat and filters. */
export interface CategoryVisual {
  name: string;
  color: string;
}

export const CATEGORY_PALETTE: CategoryVisual[] = [
  { name: 'Housing', color: '#6B7FD7' },
  { name: 'Food', color: '#E0925A' },
  { name: 'Transport', color: '#4FA3A5' },
  { name: 'Shopping', color: '#CC78A6' },
  { name: 'Bills', color: '#A0A35A' },
  { name: 'Health', color: '#D9706B' },
  { name: 'Entertainment', color: '#9A7BD0' },
  { name: 'Other', color: '#A8A29E' },
];

/** Color mapping for the app's category enum (includes Transport/Medical/Unknown
 * beyond the 8-swatch palette used on kitchen-sink). */
export const CATEGORY_COLORS: Record<CategoryType, string> = {
  'Food & Grocery': '#e0925a',
  'Daily Expenses': '#c9a27a',
  'Clothing & Apparel': '#cc78a6',
  'General Shopping & Electronics': '#cc78a6',
  'Travel & Trips': '#4fa3a5',
  Transport: '#4fa3a5',
  Medical: '#d9706b',
  'Subscriptions & Utilities': '#a0a35a',
  'Trading & Investments': '#6b7fd7',
  'Peer Transfers': '#9a7bd0',
  'Bank Charges': '#d9706b',
  Income: '#059669',
  Refund: '#0ea5e9',
  Other: '#a8a29e',
  Unknown: '#78716c',
};

/**
 * Small UPI payments at or under this amount that nothing else could place
 * (autos, snacks, odd errands, each to a different person) go to Daily
 * Expenses automatically instead of piling up as unclassified.
 */
export const DAILY_EXPENSE_MAX = 100;

const UPI_RE = /^(?:[A-Za-z]{2,5}:)?UPI/i;

/** A small UPI payment out: the shape Daily Expenses is for. */
export function isSmallUpiDebit(row: { type: string; amount: number; particulars: string }): boolean {
  return row.type === 'debit' && row.amount <= DAILY_EXPENSE_MAX && UPI_RE.test(row.particulars.trim());
}
