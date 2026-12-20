import {
  ArrowDownLeft,
  Bus,
  Coffee,
  CircleQuestionMark,
  Landmark,
  Pill,
  Plane,
  Repeat,
  RotateCcw,
  Shapes,
  Shirt,
  ShoppingBag,
  ShoppingBasket,
  TrendingUp,
  Users,
  type LucideIcon,
} from 'lucide-react';
import type { CategoryType } from './categories';

/** One icon per category (color lives in CATEGORY_COLORS). Icons are for
 * pickers and lists where a shape helps scanning; color never travels alone. */
export const CATEGORY_ICONS: Record<CategoryType, LucideIcon> = {
  'Food & Grocery': ShoppingBasket,
  'Daily Expenses': Coffee,
  'Clothing & Apparel': Shirt,
  'General Shopping & Electronics': ShoppingBag,
  'Travel & Trips': Plane,
  Transport: Bus,
  Medical: Pill,
  'Subscriptions & Utilities': Repeat,
  'Trading & Investments': TrendingUp,
  'Peer Transfers': Users,
  'Bank Charges': Landmark,
  Income: ArrowDownLeft,
  Refund: RotateCcw,
  Other: Shapes,
  Unknown: CircleQuestionMark,
};
