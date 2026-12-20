'use client';

import { useLayoutEffect, useRef } from 'react';
import { cn } from 'cn';

/**
 * Segmented control with one pill that slides to the active option
 * (transitions.dev "tabs sliding"). The pill is positioned by writing its
 * transform/width straight to the DOM: first paint and resizes jump without
 * a transition, user changes glide (250ms, smooth-out).
 */
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  label,
  className,
}: {
  value: T;
  onChange: (value: T) => void;
  options: { value: T; label: React.ReactNode }[];
  label: string;
  className?: string;
}) {
  const listRef = useRef<HTMLDivElement>(null);
  const pillRef = useRef<HTMLSpanElement>(null);
  const placed = useRef(false);

  useLayoutEffect(() => {
    const list = listRef.current;
    const pill = pillRef.current;
    if (!list || !pill) return;
    const place = (animate: boolean) => {
      const active = list.querySelector<HTMLElement>('[aria-checked="true"]');
      if (!active) return;
      if (!animate) pill.style.transition = 'none';
      pill.style.transform = `translateX(${active.offsetLeft}px)`;
      pill.style.width = `${active.offsetWidth}px`;
      if (!animate) {
        void pill.offsetWidth;
        pill.style.transition = '';
      }
    };
    place(placed.current);
    placed.current = true;
    const observer = new ResizeObserver(() => place(false));
    observer.observe(list);
    return () => observer.disconnect();
  }, [value]);

  return (
    <div
      ref={listRef}
      role="radiogroup"
      aria-label={label}
      className={cn(
        'relative inline-flex h-8 items-center rounded-md border border-border bg-surface p-0.5',
        className,
      )}
    >
      <span
        ref={pillRef}
        aria-hidden
        className="absolute top-0.5 bottom-0.5 left-0 rounded-[5px] bg-raised shadow-[inset_0_0_0_1px_var(--border-strong)] transition-[transform,width] duration-250 ease-smooth motion-reduce:transition-none"
      />
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(option.value)}
            className={cn(
              'relative z-10 h-full rounded-[5px] px-2.5 text-[12.5px] whitespace-nowrap transition-colors duration-150',
              active ? 'text-foreground' : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
