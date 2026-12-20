'use client';

import { Check, CircleQuestionMark, GitFork } from 'lucide-react';
import { cn } from 'cn';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import type { ReviewState } from '@/lib/dashboard';

/**
 * The review tier, said quietly. Applied rows show nothing (or a faint dot
 * when a saved rule did it). Suggested rows offer a one-tap confirm. Unknown
 * and conflicting rows get the brass mark: these are the ones that count
 * toward "to review".
 */
export function StatusMark({
  state,
  ruleMatched,
  onConfirm,
  confirming,
  className,
}: {
  state: ReviewState;
  ruleMatched: boolean;
  onConfirm: () => void;
  confirming?: boolean;
  className?: string;
}) {
  const base = cn(
    'grid size-7 place-items-center rounded-md transition-colors duration-150',
    className,
  );

  if (state === 'suggested') {
    return (
      <Tooltip>
        <TooltipTrigger
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onConfirm();
          }}
          disabled={confirming}
          aria-label="Confirm suggested category"
          className={cn(base, 'pressable text-muted-foreground hover:bg-accent-soft hover:text-accent disabled:opacity-50')}
        >
          <Check className="size-4" strokeWidth={1.8} />
        </TooltipTrigger>
        <TooltipContent>Suggested. Confirm this category</TooltipContent>
      </Tooltip>
    );
  }

  if (state === 'unknown' || state === 'conflict') {
    const Icon = state === 'unknown' ? CircleQuestionMark : GitFork;
    return (
      <Tooltip>
        <TooltipTrigger
          render={<span tabIndex={0} />}
          aria-label={state === 'unknown' ? 'Needs a category' : 'Rule conflict'}
          className={cn(base, 'text-accent')}
        >
          <Icon className="size-4" strokeWidth={1.8} />
        </TooltipTrigger>
        <TooltipContent>
          {state === 'unknown'
            ? 'Not enough to go on. Pick a category'
            : 'You’ve categorised this vendor two ways. Pick one'}
        </TooltipContent>
      </Tooltip>
    );
  }

  if (ruleMatched) {
    return (
      <Tooltip>
        <TooltipTrigger
          render={<span tabIndex={0} />}
          aria-label="Matched one of your rules"
          className={cn(base, 'text-subtle')}
        >
          <span className="size-1.5 rounded-full bg-current" />
        </TooltipTrigger>
        <TooltipContent>Matched one of your rules</TooltipContent>
      </Tooltip>
    );
  }
  return <span aria-hidden className={base} />;
}
