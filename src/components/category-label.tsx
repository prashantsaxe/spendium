import { cn } from 'cn';
import { CATEGORY_COLORS, type CategoryType } from '@/lib/categories';
import { CATEGORY_ICONS } from '@/lib/category-visuals';

export function CategoryDot({ category, className }: { category: CategoryType; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn('size-2 shrink-0 rounded-full', className)}
      style={{ backgroundColor: CATEGORY_COLORS[category] }}
    />
  );
}

/** Category as dot + name (color never travels alone). `icon` swaps the dot
 * for the category's icon tinted in its color, for pickers. */
export function CategoryLabel({
  category,
  icon = false,
  className,
}: {
  category: CategoryType;
  icon?: boolean;
  className?: string;
}) {
  const Icon = CATEGORY_ICONS[category];
  return (
    <span className={cn('inline-flex min-w-0 items-center gap-2', className)}>
      {icon ? (
        <Icon
          aria-hidden
          className="size-3.5 shrink-0"
          strokeWidth={1.8}
          style={{ color: CATEGORY_COLORS[category] }}
        />
      ) : (
        <CategoryDot category={category} />
      )}
      <span className="truncate">{category}</span>
    </span>
  );
}

/** The category's icon on a soft tint of its own color: the anchor for a
 * list row or a sheet header. Color never travels alone (the name is always
 * next to it). */
export function CategoryTile({
  category,
  size = 32,
  className,
}: {
  category: CategoryType;
  size?: number;
  className?: string;
}) {
  const Icon = CATEGORY_ICONS[category];
  const color = CATEGORY_COLORS[category];
  return (
    <span
      aria-hidden
      className={cn('grid shrink-0 place-items-center rounded-lg', className)}
      style={{
        width: size,
        height: size,
        background: `color-mix(in oklab, ${color} 14%, transparent)`,
      }}
    >
      <Icon style={{ color, width: size * 0.5, height: size * 0.5 }} strokeWidth={1.8} />
    </span>
  );
}
