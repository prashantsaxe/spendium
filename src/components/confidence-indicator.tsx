'use client';

import { CircleAlert, Sparkles } from 'lucide-react';
import { cn } from 'cn';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';

/** How a transaction got its category. The state is carried by icon *shape*
 * first (dot / sparkles / alert) so it reads without color, and every state
 * has a tooltip that explains it. Clicking the indicator opens the chat
 * correction flow for that row (wiring lands with the dashboard). */
export type ConfidenceState = 'rule' | 'ai' | 'review';

const STATES: Record<
  ConfidenceState,
  { label: string; tooltip: string; className: string }
> = {
  rule: {
    label: 'Rule-matched',
    tooltip: 'Matched a rule you saved',
    className: 'text-subtle',
  },
  ai: {
    label: 'AI-guessed',
    tooltip: 'Categorised automatically — an AI guess',
    className: 'text-muted-foreground',
  },
  review: {
    label: 'Needs review',
    tooltip: 'Needs review — click to correct in chat',
    className: 'text-warning',
  },
};

export function ConfidenceIndicator({
  state,
  onActivate,
  className,
}: {
  state: ConfidenceState;
  onActivate?: () => void;
  className?: string;
}) {
  const meta = STATES[state];
  return (
    <Tooltip>
      <TooltipTrigger
        type="button"
        aria-label={meta.label}
        onClick={onActivate}
        className={cn(
          'inline-flex size-6 items-center justify-center rounded-full outline-none transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50',
          meta.className,
          className,
        )}
      >
        {state === 'rule' ? (
          <span aria-hidden className="size-1.5 rounded-full bg-current" />
        ) : state === 'ai' ? (
          <Sparkles aria-hidden width={16} height={16} strokeWidth={1.5} />
        ) : (
          <CircleAlert aria-hidden width={16} height={16} strokeWidth={1.5} />
        )}
      </TooltipTrigger>
      <TooltipContent>{meta.tooltip}</TooltipContent>
    </Tooltip>
  );
}
