'use client';

import { Combobox } from '@base-ui/react/combobox';
import { Check, Search } from 'lucide-react';
import { cn } from 'cn';
import { CategoryLabel } from '@/components/category-label';
import { CATEGORIES, type CategoryType } from '@/lib/categories';

const popupClass =
  'w-64 origin-(--transform-origin) overflow-hidden rounded-lg border border-border-strong bg-popover text-popover-foreground shadow-(--shadow-float) outline-none transition-[opacity,scale] duration-200 ease-smooth data-starting-style:scale-[0.97] data-starting-style:opacity-0 data-ending-style:scale-[0.99] data-ending-style:opacity-0 data-ending-style:duration-150 motion-reduce:data-starting-style:scale-100';

function PickerBody({ placeholder }: { placeholder: string }) {
  return (
    <>
      <div className="flex items-center gap-2 border-b border-border px-2.5">
        <Search className="size-3.5 shrink-0 text-muted-foreground" strokeWidth={1.8} />
        <Combobox.Input
          placeholder={placeholder}
          className="h-9 w-full bg-transparent text-[13px] text-foreground outline-none placeholder:text-subtle"
        />
      </div>
      <Combobox.Empty>
        <p className="px-3 py-3 text-[12px] text-muted-foreground">No category matches.</p>
      </Combobox.Empty>
      <Combobox.List className="max-h-[min(20rem,var(--available-height))] overflow-y-auto overscroll-contain p-1 scroll-py-1 data-empty:p-0">
        {(category: CategoryType) => (
          <Combobox.Item
            key={category}
            value={category}
            className="grid cursor-default grid-cols-[1fr_auto] items-center gap-2 rounded-md px-2 py-1.5 text-[13px] text-muted-foreground outline-none select-none data-highlighted:bg-raised data-highlighted:text-foreground data-selected:text-foreground"
          >
            <CategoryLabel category={category} icon />
            <Combobox.ItemIndicator>
              <Check className="size-3.5 text-accent" strokeWidth={2} />
            </Combobox.ItemIndicator>
          </Combobox.Item>
        )}
      </Combobox.List>
    </>
  );
}

/** Pick one category. Searchable (type to filter), keyboard-first, opens
 * from its trigger. The trigger's look is the caller's. */
export function CategoryPicker({
  value,
  onSelect,
  triggerClassName,
  triggerLabel,
  children,
  align = 'start',
}: {
  value: CategoryType | null;
  onSelect: (category: CategoryType) => void;
  triggerClassName?: string;
  triggerLabel: string;
  children: React.ReactNode;
  align?: 'start' | 'end' | 'center';
}) {
  return (
    <Combobox.Root
      items={CATEGORIES}
      value={value}
      autoHighlight
      onValueChange={(next) => {
        if (typeof next === 'string' && next !== value) onSelect(next as CategoryType);
      }}
    >
      <Combobox.Trigger aria-label={triggerLabel} className={triggerClassName}>
        {children}
      </Combobox.Trigger>
      <Combobox.Portal>
        <Combobox.Positioner align={align} sideOffset={6} className="z-50">
          <Combobox.Popup aria-label="Choose a category" className={popupClass}>
            <PickerBody placeholder="Find a category" />
          </Combobox.Popup>
        </Combobox.Positioner>
      </Combobox.Portal>
    </Combobox.Root>
  );
}

/** Pick several categories (table filter). */
export function CategoryMultiPicker({
  value,
  onChange,
  triggerClassName,
  children,
}: {
  value: CategoryType[];
  onChange: (categories: CategoryType[]) => void;
  triggerClassName?: string;
  children: React.ReactNode;
}) {
  return (
    <Combobox.Root
      items={CATEGORIES}
      multiple
      value={value}
      onValueChange={(next) => onChange((next as CategoryType[] | null) ?? [])}
    >
      <Combobox.Trigger aria-label="Filter by category" className={cn(triggerClassName)}>
        {children}
      </Combobox.Trigger>
      <Combobox.Portal>
        <Combobox.Positioner align="start" sideOffset={6} className="z-50">
          <Combobox.Popup aria-label="Filter by category" className={popupClass}>
            <PickerBody placeholder="Filter categories" />
          </Combobox.Popup>
        </Combobox.Positioner>
      </Combobox.Portal>
    </Combobox.Root>
  );
}
