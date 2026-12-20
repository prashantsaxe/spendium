'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { ChevronDown, Search, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { cn } from 'cn';
import { CategoryLabel } from '@/components/category-label';
import { CategoryPicker } from '@/components/category-picker';
import { useOpenInLedger } from '@/components/overview/panel';
import { buttonVariants } from '@/components/ui/button';
import type { Rule } from '@/db/schema';
import { useDeleteRule, useRuleBehaviour, useUpdateRule } from '@/hooks/use-rules';
import type { CategoryType } from '@/lib/categories';
import { matchedRulesFor } from '@/lib/dashboard';
import { formatDay } from '@/lib/format';
import { EASE } from '@/lib/motion';
import { notify } from '@/lib/toast';
import { useAppStore } from '@/store/use-app-store';
import { Skeleton } from './screen-states';

/**
 * What Spendium has learned. Each rule is "bank text containing X is
 * category Y", applied to every upload before anything reaches the
 * categoriser. Rules your answers disagree about come first, because until
 * one category wins their payments keep landing in Review.
 */
export function RulesScreen() {
  const hydrated = useAppStore((s) => s.hydrated);
  const rules = useAppStore((s) => s.rules);
  const transactions = useAppStore((s) => s.transactions);
  const [query, setQuery] = useState('');

  const matches = useMemo(() => {
    const byRule = new Map<string, string[]>(rules.map((rule) => [rule.id, []]));
    for (const row of transactions) {
      for (const rule of matchedRulesFor(row, rules)) byRule.get(rule.id)?.push(row.id);
    }
    return byRule;
  }, [transactions, rules]);

  const q = query.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
  const visible = rules
    .filter((rule) => !q || rule.vendorPattern.includes(q) || rule.category.toLowerCase().replace(/[^a-z0-9]/g, '').includes(q))
    .sort(
      (a, b) =>
        Date.parse(String(b.createdAt)) - Date.parse(String(a.createdAt)) ||
        a.vendorPattern.localeCompare(b.vendorPattern),
    );
  const disputed = visible.filter(isDisputed);
  const settled = visible.filter((rule) => !isDisputed(rule));

  if (!hydrated) return <Skeleton className="h-80" />;

  if (rules.length === 0) {
    return (
      <section className="mx-auto max-w-lg pt-10 text-center">
        <h2 className="page-title text-[24px]">Nothing learned yet</h2>
        <p className="mt-2 text-[14px] text-muted-foreground">
          Answer a vendor in Review, or tell the copilot something like &ldquo;Zomato is always Food &amp;
          Grocery&rdquo;. Each answer is saved here and applied to every statement after.
        </p>
      </section>
    );
  }

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <p className="text-[14px]">
          <span className="tabular-nums">{rules.length}</span> {rules.length === 1 ? 'rule' : 'rules'}.{' '}
          <span className="text-muted-foreground">Applied to every upload, before the categoriser sees anything.</span>
        </p>
        {rules.length > 6 && (
          <label className="relative block w-full sm:w-56">
            <Search aria-hidden className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <span className="sr-only">Find a rule</span>
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Find a vendor or category"
              className="h-8 w-full rounded-md border border-border bg-surface pr-2.5 pl-8 text-[13px] outline-none placeholder:text-subtle focus-visible:border-border-strong focus-visible:ring-3 focus-visible:ring-ring/50"
            />
          </label>
        )}
      </div>

      {disputed.length > 0 && (
        <RuleList title="Needs a decision" hint="Your answers disagree. Pick one and its payments leave Review." rules={disputed} matches={matches} />
      )}
      <RuleList title={disputed.length > 0 ? 'Settled' : null} rules={settled} matches={matches} />
      {visible.length === 0 && <p className="py-8 text-center text-[13px] text-muted-foreground">No rule matches &ldquo;{query}&rdquo;.</p>}
    </div>
  );
}

function isDisputed(rule: Rule): boolean {
  return rule.alternates.some((alt) => alt !== rule.category);
}

function RuleList({
  title,
  hint,
  rules,
  matches,
}: {
  title: string | null;
  hint?: string;
  rules: Rule[];
  matches: Map<string, string[]>;
}) {
  if (rules.length === 0) return null;
  return (
    <section className="mb-6">
      {title && (
        <header className="mb-2 px-1">
          <h2 className="text-[13px] font-medium">{title}</h2>
          {hint && <p className="text-[12px] text-muted-foreground">{hint}</p>}
        </header>
      )}
      <ul className="overflow-hidden rounded-lg border border-border bg-surface">
        <AnimatePresence initial={false}>
          {rules.map((rule) => (
            <motion.li
              key={rule.id}
              layout="position"
              exit={{ opacity: 0, height: 0, transition: { duration: 0.15, ease: EASE } }}
              transition={{ duration: 0.25, ease: EASE }}
              className="border-b border-border last:border-b-0"
            >
              <RuleRow rule={rule} matchIds={matches.get(rule.id) ?? []} />
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
    </section>
  );
}

function RuleRow({ rule, matchIds }: { rule: Rule; matchIds: string[] }) {
  const update = useUpdateRule();
  const remove = useDeleteRule();
  const open = useOpenInLedger();
  const disputed = isDisputed(rule);
  const candidates = [...new Set([rule.category, ...(rule.alternates as CategoryType[])])];

  const setCategory = (category: CategoryType) => {
    if (category === 'Unknown' || (category === rule.category && !disputed)) return;
    update.mutate(
      { id: rule.id, category },
      {
        onSuccess: (data) =>
          notify(`“${rule.vendorPattern}” is now ${category}`, {
            description: `${data.transactions.length} ${data.transactions.length === 1 ? 'payment' : 'payments'} updated.`,
          }),
      },
    );
  };

  return (
    <div className="grid gap-x-5 gap-y-2.5 px-4 py-3.5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center lg:px-5">
      <div className="min-w-0">
        <p className="flex items-baseline gap-2">
          <span className="text-[12px] text-subtle">Bank text contains</span>
          <span className="truncate font-mono text-[13px]" title={rule.vendorPattern}>
            {rule.vendorPattern}
          </span>
        </p>
        <p className="mt-1 flex flex-wrap items-center gap-x-2 text-[12px] text-muted-foreground tabular-nums">
          {matchIds.length > 0 ? (
            <button
              type="button"
              onClick={() => open.ids(matchIds, `matching “${rule.vendorPattern}”`)}
              className="hover:text-foreground hover:underline"
            >
              {matchIds.length} {matchIds.length === 1 ? 'payment' : 'payments'}
            </button>
          ) : (
            <span>No payments yet</span>
          )}
          <span aria-hidden>·</span>
          <span>Added {formatDay(new Date(rule.createdAt).toISOString().slice(0, 10))}</span>
        </p>
        <RuleBehaviour rule={rule} />
      </div>

      <div className={cn('flex flex-wrap items-center gap-1.5 sm:justify-end', !disputed && 'max-sm:-ml-2.5')}>
        {disputed ? (
          candidates.map((cat) => (
            <button
              key={cat}
              type="button"
              disabled={update.isPending}
              onClick={() => setCategory(cat)}
              className={cn(buttonVariants({ variant: 'secondary', size: 'sm' }), 'pressable border border-border-strong')}
            >
              <CategoryLabel category={cat} />
            </button>
          ))
        ) : (
          <CategoryPicker
            value={rule.category}
            onSelect={setCategory}
            triggerLabel={`Change the category for ${rule.vendorPattern}`}
            triggerClassName={cn(buttonVariants({ variant: 'ghost', size: 'sm' }), 'pressable gap-2')}
            align="end"
          >
            <CategoryLabel category={rule.category} />
            <ChevronDown className="size-3.5 text-muted-foreground" />
          </CategoryPicker>
        )}
        <DeleteButton
          className="max-sm:ml-auto"
          pending={remove.isPending}
          onConfirm={() =>
            remove.mutate(rule.id, {
              onSuccess: () =>
                notify(`Removed “${rule.vendorPattern}”`, {
                  description: 'Its payments keep their categories. Future uploads won’t use it.',
                }),
            })
          }
        />
      </div>
    </div>
  );
}

const DIRECTIONS = [
  { value: 'any', label: 'In & out' },
  { value: 'credit', label: 'Money in' },
  { value: 'debit', label: 'Money out' },
] as const;

/**
 * Which payments a rule covers and whether it decides or asks. For people
 * whose money means different things: "Dad, money in: always ask me".
 */
function RuleBehaviour({ rule }: { rule: Rule }) {
  const change = useRuleBehaviour();
  const asks = rule.mode === 'ask';
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2">
      <select
        aria-label={`Which payments “${rule.vendorPattern}” applies to`}
        value={rule.direction}
        disabled={change.isPending}
        onChange={(e) =>
          change.mutate({ id: rule.id, direction: e.target.value as Rule['direction'] })
        }
        className="h-7 rounded-md border border-border bg-surface px-2 text-[12px] text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/40"
      >
        {DIRECTIONS.map((d) => (
          <option key={d.value} value={d.value}>
            {d.label}
          </option>
        ))}
      </select>
      <button
        type="button"
        role="switch"
        aria-checked={asks}
        disabled={change.isPending}
        onClick={() => change.mutate({ id: rule.id, mode: asks ? 'categorize' : 'ask' })}
        title="Suggest the category but put every payment in Review for you to decide"
        className={cn(
          'pressable inline-flex h-7 items-center gap-1.5 rounded-md border px-2 text-[12px] transition-colors',
          asks
            ? 'border-accent/40 bg-accent-soft text-accent'
            : 'border-border bg-surface text-muted-foreground hover:text-foreground',
        )}
      >
        <span
          aria-hidden
          className={cn('size-1.5 rounded-full', asks ? 'bg-accent' : 'bg-border-strong')}
        />
        Always ask me
      </button>
    </div>
  );
}

/** Two-step delete in place: the first press arms it for 3s, the second
 * removes. No dialog for something this small, and no accidental loss. */
function DeleteButton({
  pending,
  onConfirm,
  className,
}: {
  pending: boolean;
  onConfirm: () => void;
  className?: string;
}) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const timer = setTimeout(() => setArmed(false), 3000);
    return () => clearTimeout(timer);
  }, [armed]);

  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => (armed ? onConfirm() : setArmed(true))}
      aria-label={armed ? 'Confirm: remove this rule' : 'Remove this rule'}
      className={cn(
        buttonVariants({ variant: 'ghost', size: 'sm' }),
        'pressable overflow-hidden transition-[width,color,background-color] duration-[var(--duration-fast)]',
        className,
        armed ? 'text-negative hover:bg-negative/10 hover:text-negative' : 'text-subtle hover:text-foreground',
      )}
    >
      <Trash2 className="size-3.5" />
      <AnimatePresence initial={false}>
        {armed && (
          <motion.span
            initial={{ opacity: 0, width: 0 }}
            animate={{ opacity: 1, width: 'auto' }}
            exit={{ opacity: 0, width: 0 }}
            transition={{ duration: 0.25, ease: EASE }}
            className="whitespace-nowrap"
          >
            Remove?
          </motion.span>
        )}
      </AnimatePresence>
    </button>
  );
}
