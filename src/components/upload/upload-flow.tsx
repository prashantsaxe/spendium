'use client';

import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ArrowRight, Check, ChevronDown, Eye, EyeOff, FileText, Lock, RotateCcw, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { cn } from 'cn';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { reviewCounts } from '@/lib/dashboard';
import { DURATION_BASE, EASE, EASE_BOUNCE } from '@/lib/motion';
import { buildReviewQueue } from '@/lib/review-queue';
import { notify } from '@/lib/toast';
import {
  UploadError,
  MAX_UPLOAD_LABEL,
  parseWarningText,
  uploadStatement,
  type UploadEvent,
  type UploadResult,
} from '@/lib/upload-client';
import { useAppStore } from '@/store/use-app-store';

type Stage = Exclude<UploadEvent['stage'], 'done' | 'error'>;
type Counts = { total?: number; matched?: number };

type Phase =
  | { kind: 'idle' }
  | { kind: 'password'; file: File; wrongPassword: boolean; message: string }
  | { kind: 'working'; file: File; stage: Stage; counts: Counts; startedAt: number }
  | { kind: 'done'; file: File; result: UploadResult; counts: Counts }
  | { kind: 'error'; file: File; error: UploadError; counts: Counts };

const STAGES: { key: Stage; label: string; during: string; detail: (c: Counts) => string | null }[] = [
  {
    key: 'reading',
    label: 'Reading the PDF',
    during: 'reading the PDF',
    detail: () => 'Names, account and phone numbers are removed here, before anything else sees the text',
  },
  {
    key: 'matching',
    label: 'Applying your rules',
    during: 'applying your rules',
    detail: (c) => (c.total !== undefined ? `${c.total} transactions found` : null),
  },
  {
    key: 'categorizing',
    label: 'Categorising the rest',
    during: 'categorising',
    detail: (c) =>
      c.total !== undefined && c.matched !== undefined
        ? c.matched === 0
          ? `None matched a rule yet, so all ${c.total} go to the categoriser`
          : `${c.matched} matched your rules, ${c.total - c.matched} go to the categoriser`
        : null,
  },
  { key: 'saving', label: 'Saving', during: 'saving', detail: () => null },
];

/**
 * Upload a statement: drop zone → optional password prompt (e.g. SBI PDFs) →
 * real stages streamed from the server → a summary that says what happened
 * and what needs you. The wait is the longest in the app (often 20–60s), so
 * it narrates what is actually happening, never a fake progress bar.
 */
export function UploadFlow({ onFinished }: { onFinished?: () => void }) {
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' });
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const start = async (file: File, password?: string) => {
    const counts: Counts = {};
    setPhase({ kind: 'working', file, stage: 'reading', counts, startedAt: Date.now() });
    try {
      const result = await uploadStatement(
        file,
        (event) => {
          if ('total' in event) counts.total = event.total;
          if ('matched' in event) counts.matched = event.matched;
          setPhase((p) => (p.kind === 'working' ? { ...p, stage: event.stage, counts: { ...counts } } : p));
        },
        password ? { password } : undefined,
      );
      const app = useAppStore.getState();
      app.addTransactions(result.transactions);
      app.markChanged(result.transactions.map((t) => t.id));
      if (!mounted.current) {
        notify(`${file.name} is in`, {
          description: `${result.transactions.length} transactions added.`,
        });
      }
      setPhase({ kind: 'done', file, result, counts: { ...counts } });
    } catch (error) {
      const err =
        error instanceof UploadError
          ? error
          : new UploadError('The upload didn’t reach the server. Check your connection and try again.', 0, null);
      if (err.code === 'PASSWORD_REQUIRED' || err.code === 'INCORRECT_PASSWORD') {
        setPhase({
          kind: 'password',
          file,
          wrongPassword: err.code === 'INCORRECT_PASSWORD',
          message: err.message,
        });
        return;
      }
      if (!mounted.current) notify(`${file.name} didn’t upload`, { description: err.message, tone: 'error' });
      setPhase({ kind: 'error', file, error: err, counts: { ...counts } });
    }
  };

  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={phase.kind}
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -4, transition: { duration: 0.15 } }}
        transition={{ duration: DURATION_BASE / 1000, ease: EASE }}
      >
        {phase.kind === 'idle' && <DropZone onFile={(file) => start(file)} />}
        {phase.kind === 'password' && (
          <PasswordPrompt
            phase={phase}
            onSubmit={(password) => start(phase.file, password)}
            onAnother={() => setPhase({ kind: 'idle' })}
          />
        )}
        {phase.kind === 'working' && <Progress phase={phase} />}
        {phase.kind === 'done' && (
          <Summary phase={phase} onAnother={() => setPhase({ kind: 'idle' })} onFinished={onFinished} />
        )}
        {phase.kind === 'error' && (
          <Failure phase={phase} onRetry={() => start(phase.file)} onAnother={() => setPhase({ kind: 'idle' })} />
        )}
      </motion.div>
    </AnimatePresence>
  );
}

/* ── Drop zone ─────────────────────────────────────────────────────────── */

function DropZone({ onFile }: { onFile: (file: File) => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const reduced = useReducedMotion();

  const accept = (file: File | undefined) => {
    if (!file) return;
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      setRefused(`“${file.name}” isn’t a PDF. Download the statement as PDF from your bank and drop that.`);
      return;
    }
    setRefused(null);
    onFile(file);
  };

  return (
    <div>
      <motion.button
        type="button"
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          if (!dragging) setDragging(true);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          accept(e.dataTransfer.files?.[0]);
        }}
        animate={reduced ? undefined : { scale: dragging ? 1.01 : 1 }}
        transition={{ duration: 0.25, ease: EASE }}
        className={cn(
          'group relative flex w-full flex-col items-center rounded-lg border border-dashed px-6 py-10 text-center outline-none transition-colors duration-[var(--duration-quick)] focus-visible:ring-3 focus-visible:ring-ring/50',
          dragging
            ? 'border-accent bg-accent-soft'
            : 'border-border-strong bg-surface hover:border-muted-foreground/60 hover:bg-raised/60',
        )}
      >
        <motion.span
          aria-hidden
          animate={reduced ? undefined : { y: dragging ? -4 : 0 }}
          transition={{ duration: 0.25, ease: EASE }}
          className={cn(
            'mb-4 grid size-11 place-items-center rounded-full border transition-colors duration-[var(--duration-quick)]',
            dragging ? 'border-accent/50 text-accent' : 'border-border-strong text-muted-foreground group-hover:text-foreground',
          )}
        >
          <FileText className="size-5" strokeWidth={1.5} />
        </motion.span>
        <span className="text-[15px] font-medium">
          {dragging ? 'Drop to upload' : 'Drop your bank statement here'}
        </span>
        <span className="mt-1 text-[13px] text-muted-foreground">
          or <span className="text-foreground underline decoration-border-strong underline-offset-4">choose a PDF</span>, up to {MAX_UPLOAD_LABEL}
        </span>
        <span className="mt-5 max-w-sm text-[12px] text-subtle">
          Read in memory and never stored. Personal details are removed before the text reaches the categoriser.
        </span>
      </motion.button>
      <input
        ref={inputRef}
        type="file"
        accept="application/pdf,.pdf"
        className="sr-only"
        tabIndex={-1}
        onChange={(e) => {
          accept(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      {refused && (
        <p role="alert" className="mt-3 text-[13px] text-muted-foreground">
          {refused}
        </p>
      )}
    </div>
  );
}

/* ── Password prompt ───────────────────────────────────────────────────── */

function PasswordPrompt({
  phase,
  onSubmit,
  onAnother,
}: {
  phase: Extract<Phase, { kind: 'password' }>;
  onSubmit: (password: string) => void;
  onAnother: () => void;
}) {
  const [password, setPassword] = useState('');
  const [revealed, setRevealed] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = password;
    if (!trimmed) return;
    setPassword('');
    onSubmit(trimmed);
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <FileLine file={phase.file} />
      <div className="flex items-start gap-3">
        <span
          aria-hidden
          className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-full border border-border-strong bg-surface text-muted-foreground"
        >
          <Lock className="size-4" strokeWidth={1.6} />
        </span>
        <div className="min-w-0">
          <p className="text-[15px] font-medium">
            {phase.wrongPassword ? 'Password didn’t match' : 'This PDF is password-protected'}
          </p>
          <p className="mt-1 text-[13px] text-muted-foreground">
            {phase.wrongPassword
              ? phase.message
              : 'Enter the PDF password to unlock it in memory. It’s never stored or logged.'}
          </p>
        </div>
      </div>

      <div className="space-y-1.5">
        <label htmlFor="pdf-password" className="text-[12px] font-medium text-muted-foreground">
          Statement password
        </label>
        <div className="relative">
          <Input
            id="pdf-password"
            type={revealed ? 'text' : 'password'}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Enter PDF password"
            autoComplete="off"
            autoFocus
            aria-invalid={phase.wrongPassword || undefined}
            className="h-9 pr-10"
          />
          <button
            type="button"
            onClick={() => setRevealed((v) => !v)}
            aria-label={revealed ? 'Hide password' : 'Show password'}
            className="absolute inset-y-0 right-0 flex w-9 items-center justify-center text-muted-foreground hover:text-foreground"
          >
            {revealed ? <EyeOff className="size-4" strokeWidth={1.6} /> : <Eye className="size-4" strokeWidth={1.6} />}
          </button>
        </div>
        <p className="text-[12px] text-subtle">
          Example: SBI statements commonly use your date of birth or the last digits of your registered mobile / account number.
        </p>
      </div>

      <div className="flex flex-wrap gap-2 pt-1">
        <Button type="submit" disabled={password.length === 0}>
          Unlock & upload
          <ArrowRight className="size-3.5" />
        </Button>
        <Button type="button" variant="ghost" onClick={onAnother}>
          Choose another file
        </Button>
      </div>
    </form>
  );
}

/* ── Progress ──────────────────────────────────────────────────────────── */

function Progress({ phase }: { phase: Extract<Phase, { kind: 'working' }> }) {
  const seconds = useElapsed(phase.startedAt);
  const current = STAGES.findIndex((s) => s.key === phase.stage);
  return (
    <div role="status" aria-live="polite">
      <FileLine file={phase.file} trailing={seconds >= 5 ? `${seconds}s` : null} />
      <ol className="mt-5 flex flex-col">
        {STAGES.map((stage, i) => {
          const state = i < current ? 'done' : i === current ? 'active' : 'pending';
          const detail = state === 'pending' ? null : stage.detail(phase.counts);
          return (
            <li key={stage.key} className="grid grid-cols-[1.25rem_minmax(0,1fr)] gap-x-3 pb-4 last:pb-0">
              <StageMark state={state} />
              <div className="min-w-0">
                <p
                  className={cn(
                    'text-[14px] leading-5',
                    state === 'pending' && 'text-subtle',
                    state === 'done' && 'text-muted-foreground',
                  )}
                >
                  {state === 'active' ? <span className="t-shimmer">{stage.label}</span> : stage.label}
                </p>
                {detail && <p className="mt-0.5 text-[12px] text-subtle tabular-nums">{detail}</p>}
                {state === 'active' && stage.key === 'categorizing' && seconds >= 15 && (
                  <p className="mt-0.5 text-[12px] text-subtle">
                    This is the slow part. Large statements can take up to a minute.
                  </p>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function StageMark({ state }: { state: 'done' | 'active' | 'pending' }) {
  return (
    <span aria-hidden className="relative mt-0.5 grid size-4 place-items-center">
      {state === 'done' && (
        <motion.span
          initial={{ scale: 0.6, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: 0.25, ease: EASE_BOUNCE }}
          className="grid size-4 place-items-center rounded-full bg-series/20 text-series"
        >
          <Check className="size-2.5" strokeWidth={3} />
        </motion.span>
      )}
      {state === 'active' && (
        <span className="size-4 animate-spin rounded-full border-[1.5px] border-border-strong border-t-foreground [animation-duration:0.9s] motion-reduce:animate-none" />
      )}
      {state === 'pending' && <span className="size-1.5 rounded-full bg-border-strong" />}
    </span>
  );
}

function useElapsed(startedAt: number) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - startedAt) / 1000)), 500);
    return () => clearInterval(timer);
  }, [startedAt]);
  return seconds;
}

/* ── Done ──────────────────────────────────────────────────────────────── */

function Summary({
  phase,
  onAnother,
  onFinished,
}: {
  phase: Extract<Phase, { kind: 'done' }>;
  onAnother: () => void;
  onFinished?: () => void;
}) {
  const router = useRouter();
  const rules = useAppStore((s) => s.rules);
  const rows = phase.result.transactions;
  const review = useMemo(() => reviewCounts(rows, rules), [rows, rules]);
  const queue = useMemo(() => buildReviewQueue(rows, rules), [rows, rules]);
  const [showText, setShowText] = useState(false);
  const warning = parseWarningText(phase.result.parseWarnings);
  const matched = phase.counts.matched ?? 0;
  const go = (href: string) => {
    onFinished?.();
    router.push(href);
  };

  return (
    <div>
      <FileLine file={phase.file} done />
      <p className="figure mt-5 text-[34px] leading-none">{rows.length}</p>
      <p className="mt-1.5 text-[14px]">transactions added</p>
      <p className="mt-1 text-[13px] text-muted-foreground tabular-nums">
        {matched > 0 && <>{matched} sorted by your rules, </>}
        {rows.length - matched} by the categoriser
        {review.needsReview > 0 && <>, {review.needsReview} it couldn’t place</>}
      </p>
      {phase.result.dedup && phase.result.dedup.skippedDuplicates > 0 && (
        <p className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-border bg-raised/60 px-2.5 py-0.5 text-[12px] text-muted-foreground tabular-nums">
          {phase.result.dedup.skippedDuplicates}{' '}
          {phase.result.dedup.skippedDuplicates === 1 ? 'duplicate row' : 'duplicate rows'} skipped automatically
        </p>
      )}
      {warning && (
        <p role="status" className="mt-2 max-w-md text-[13px] text-accent">
          {warning}
        </p>
      )}

      <div className="mt-6 flex flex-wrap items-center gap-2">
        {queue.vendors.length > 0 ? (
          <Button onClick={() => go('/dashboard/review')}>
            Answer {queue.vendors.length} {queue.vendors.length === 1 ? 'question' : 'questions'}
            <ArrowRight className="size-3.5" />
          </Button>
        ) : (
          <Button onClick={() => go('/dashboard')}>
            See the overview
            <ArrowRight className="size-3.5" />
          </Button>
        )}
        <Button variant="ghost" onClick={onAnother}>
          Upload another
        </Button>
      </div>
      {queue.vendors.length > 0 && (
        <p className="mt-2.5 text-[12px] text-subtle">
          One answer per vendor. Each becomes a rule, so the next statement sorts itself.
        </p>
      )}

      <div className="mt-6 border-t border-border pt-3">
        <button
          type="button"
          onClick={() => setShowText((v) => !v)}
          aria-expanded={showText}
          className="flex items-center gap-1.5 text-[12px] text-muted-foreground hover:text-foreground"
        >
          <ChevronDown
            className={cn('size-3.5 transition-transform duration-[var(--duration-quick)]', showText && 'rotate-180')}
          />
          What Spendium read ({phase.result.totalPages} page{phase.result.totalPages === 1 ? '' : 's'}, personal
          details removed)
        </button>
        {showText && (
          <pre className="mt-2 max-h-56 overflow-auto rounded-md bg-background px-3 py-2.5 font-mono text-[11px] leading-relaxed whitespace-pre-wrap break-words text-muted-foreground">
            {phase.result.text}
          </pre>
        )}
      </div>
    </div>
  );
}

/* ── Error ─────────────────────────────────────────────────────────────── */

function Failure({
  phase,
  onRetry,
  onAnother,
}: {
  phase: Extract<Phase, { kind: 'error' }>;
  onRetry: () => void;
  onAnother: () => void;
}) {
  const { error } = phase;
  const stage = STAGES.find((s) => s.key === error.stage);
  // A bad PDF (422/400/413) won't improve on retry; a busy model or a
  // dropped connection might.
  const retryable = error.status === 0 || error.status >= 500;
  return (
    <div role="alert">
      <FileLine file={phase.file} failed />
      <p className="mt-5 text-[15px] font-medium">
        {stage ? `Stopped while ${stage.during}` : 'Couldn’t upload this file'}
      </p>
      <p className="mt-1 max-w-md text-[13px] text-muted-foreground">{error.message}</p>
      <div className="mt-5 flex flex-wrap gap-2">
        {retryable && (
          <Button onClick={onRetry}>
            <RotateCcw className="size-3.5" />
            Try again
          </Button>
        )}
        <Button variant={retryable ? 'ghost' : 'default'} onClick={onAnother}>
          Choose another file
        </Button>
      </div>
    </div>
  );
}

function FileLine({
  file,
  trailing,
  done,
  failed,
}: {
  file: File;
  trailing?: string | null;
  done?: boolean;
  failed?: boolean;
}) {
  return (
    <div className="flex items-center gap-3 rounded-md border border-border bg-background/60 px-3 py-2.5">
      <FileText aria-hidden className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.6} />
      <span className="min-w-0 flex-1 truncate text-[13px]">{file.name}</span>
      <span className="shrink-0 text-[12px] text-subtle tabular-nums">
        {trailing ?? fileSize(file.size)}
      </span>
      {done && <Check aria-label="Uploaded" className="size-3.5 shrink-0 text-series" strokeWidth={2.4} />}
      {failed && <X aria-label="Failed" className="size-3.5 shrink-0 text-negative" strokeWidth={2.4} />}
    </div>
  );
}

function fileSize(bytes: number): string {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
