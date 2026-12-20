'use client';

import { ChevronDown, Search, SlidersHorizontal, Tag, X } from 'lucide-react';
import { cn } from 'cn';
import { CategoryMultiPicker } from '@/components/category-picker';
import { Checkbox } from '@/components/ui/checkbox';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Segmented } from '@/components/ui/segmented';
import { activeFilterCount, type TableFilters } from '@/lib/table-filters';
import { useTableStore } from '@/store/use-table-store';

const chip =
  'pressable inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-surface px-2.5 text-[12.5px] text-muted-foreground outline-none transition-[background-color,border-color,color] duration-150 hover:border-border-strong hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 aria-expanded:border-border-strong aria-expanded:bg-raised aria-expanded:text-foreground data-[active=true]:border-accent/40 data-[active=true]:text-foreground';

const TYPE_OPTIONS: { value: TableFilters['type']; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'debit', label: 'Out' },
  { value: 'credit', label: 'In' },
];

/**
 * Search + filters. Desktop shows every control in one row; on mobile the
 * search stays and the rest folds into one "Filters" popover, so the
 * toolbar never wraps into three lines on a phone.
 */
export function Toolbar({ allTags }: { allTags: string[] }) {
  const filters = useTableStore((s) => s.filters);
  const setFilter = useTableStore((s) => s.setFilter);
  const resetFilters = useTableStore((s) => s.resetFilters);
  const count = activeFilterCount(filters);

  const controls = (
    <>
      <Segmented
        label="Money direction"
        value={filters.type}
        onChange={(v) => setFilter('type', v)}
        options={TYPE_OPTIONS}
      />
      <CategoryMultiPicker
        value={filters.categories}
        onChange={(v) => setFilter('categories', v)}
        triggerClassName={cn(
          chip,
          filters.categories.length > 0 && 'border-accent/40 text-foreground',
        )}
      >
        {filters.categories.length === 0
          ? 'Category'
          : filters.categories.length === 1
            ? filters.categories[0]
            : `${filters.categories.length} categories`}
        <ChevronDown className="size-3.5" strokeWidth={1.8} />
      </CategoryMultiPicker>
      {allTags.length > 0 && <TagFilter allTags={allTags} />}
      <Segmented
        label="Review status"
        value={filters.status}
        onChange={(v) => setFilter('status', v)}
        options={[
          { value: 'all', label: 'Any status' },
          { value: 'needs-review', label: 'Needs review' },
          { value: 'suggested', label: 'Suggested' },
        ]}
      />
    </>
  );

  return (
    <div className="flex flex-wrap items-center gap-2">
      <label className="relative flex h-8 min-w-0 flex-1 items-center sm:max-w-64">
        <Search
          aria-hidden
          className="pointer-events-none absolute left-2.5 size-3.5 text-muted-foreground"
          strokeWidth={1.8}
        />
        <span className="sr-only">Search transactions</span>
        <input
          type="search"
          value={filters.query}
          onChange={(event) => setFilter('query', event.target.value)}
          placeholder="Search vendor, note, tag…"
          className="h-full w-full rounded-md border border-border bg-surface pr-8 pl-8 text-[13px] text-foreground outline-none placeholder:text-subtle hover:border-border-strong focus:border-border-strong focus-visible:ring-3 focus-visible:ring-ring/40 [&::-webkit-search-cancel-button]:hidden"
        />
        {filters.query && (
          <button
            type="button"
            aria-label="Clear search"
            onClick={() => setFilter('query', '')}
            className="absolute right-1.5 grid size-5 place-items-center rounded text-muted-foreground hover:text-foreground"
          >
            <X className="size-3.5" strokeWidth={1.8} />
          </button>
        )}
      </label>

      <div className="hidden flex-wrap items-center gap-2 lg:flex">{controls}</div>

      <Popover>
        <PopoverTrigger className={cn(chip, 'lg:hidden')}>
          <SlidersHorizontal className="size-3.5" strokeWidth={1.8} />
          Filters
          {count > 0 && (
            <span className="grid h-4 min-w-4 place-items-center rounded-full bg-accent px-1 text-[10px] font-semibold text-accent-foreground tabular-nums">
              {count}
            </span>
          )}
        </PopoverTrigger>
        <PopoverContent align="end" className="w-[min(22rem,calc(100vw-2rem))] items-start gap-3 p-3">
          {controls}
        </PopoverContent>
      </Popover>

      {count > 0 && (
        <button
          type="button"
          onClick={resetFilters}
          className="h-8 rounded-md px-2 text-[12.5px] text-muted-foreground transition-colors hover:text-foreground"
        >
          Clear filters
        </button>
      )}
    </div>
  );
}

function TagFilter({ allTags }: { allTags: string[] }) {
  const tags = useTableStore((s) => s.filters.tags);
  const setFilter = useTableStore((s) => s.setFilter);
  const toggle = (tag: string) =>
    setFilter('tags', tags.includes(tag) ? tags.filter((t) => t !== tag) : [...tags, tag]);

  return (
    <Popover>
      <PopoverTrigger className={chip} data-active={tags.length > 0}>
        <Tag className="size-3.5" strokeWidth={1.8} />
        {tags.length === 0 ? 'Tag' : tags.length === 1 ? tags[0] : `${tags.length} tags`}
        <ChevronDown className="size-3.5" strokeWidth={1.8} />
      </PopoverTrigger>
      <PopoverContent align="start" className="max-h-72 w-56 gap-0 overflow-y-auto p-1">
        {allTags.map((tag) => (
          <label
            key={tag}
            className="flex h-8 cursor-default items-center gap-2.5 rounded-md px-2 text-[13px] text-muted-foreground hover:bg-raised hover:text-foreground"
          >
            <Checkbox checked={tags.includes(tag)} onCheckedChange={() => toggle(tag)} />
            {tag}
          </label>
        ))}
      </PopoverContent>
    </Popover>
  );
}
