'use client';

import { Checkbox as CheckboxPrimitive } from '@base-ui/react/checkbox';
import { cn } from 'cn';

/**
 * Brass checkbox. The box fills, then the check strokes in (transitions.dev
 * "checkbox check"); unticking is instant-ish. The hit area is padded to
 * 32px around the 16px box so rows are easy to tick.
 */
export function Checkbox({
  className,
  ...props
}: CheckboxPrimitive.Root.Props) {
  return (
    <CheckboxPrimitive.Root
      data-slot="checkbox"
      className={cn(
        'group/cb relative grid size-4 shrink-0 place-items-center rounded-[4px] border border-border-strong bg-transparent outline-none transition-[background-color,border-color] duration-150',
        'before:absolute before:-inset-2 before:content-[""]',
        'hover:border-muted-foreground data-checked:border-accent data-checked:bg-accent data-indeterminate:border-accent data-indeterminate:bg-accent',
        'focus-visible:ring-3 focus-visible:ring-ring/50',
        className,
      )}
      {...props}
    >
      <CheckboxPrimitive.Indicator keepMounted className="text-accent-foreground">
        <svg viewBox="0 0 12 12" fill="none" className="size-3" aria-hidden>
          <path
            d="M2.5 6.25 5 8.5l4.5-5"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            pathLength={1}
            className="[stroke-dasharray:1] [stroke-dashoffset:1] transition-[stroke-dashoffset] duration-100 group-data-checked/cb:[stroke-dashoffset:0] group-data-checked/cb:delay-[60ms] group-data-checked/cb:duration-200 group-data-indeterminate/cb:hidden motion-reduce:transition-none"
          />
          <path
            d="M3 6h6"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            className="hidden group-data-indeterminate/cb:block"
          />
        </svg>
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  );
}
