'use client';

import { useMutation } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { ArrowUp, CircleAlert, RotateCcw } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { cn } from 'cn';
import { ChangeReceipt } from '@/components/copilot/change-receipt';
import { ResultRows } from '@/components/copilot/result-rows';
import { RichText } from '@/components/copilot/rich-text';
import { ThinkingLine } from '@/components/copilot/thinking-line';
import type { Rule, Transaction } from '@/db/schema';
import { useMounted } from '@/hooks/use-media-query';
import type { ChatFilterState, RecentQueryRow } from '@/lib/agent-plan';
import {
  diffTransactions,
  summarizeChanges,
  undoRequests,
  type UndoRequest,
} from '@/lib/change-diff';
import { useAppStore } from '@/store/use-app-store';
import { useChatStore, type ChatMessage, type ChatReceipt } from '@/store/use-chat-store';

interface ChatResponse {
  reply: string;
  toolNames: string[];
  filterState?: ChatFilterState;
  lastResultRows?: RecentQueryRow[] | null;
  transactions?: Transaction[];
  rules?: Rule[];
}

const SUGGESTIONS = [
  'How much did I spend on food this month?',
  'What were my five biggest payments?',
  'Which vendors do I pay most often?',
];

const COMPOSER_MAX_PX = 140;

/**
 * The copilot conversation. History is client-side only; each request sends
 * the current message, the previous exchange and the small structured filter
 * state (never the full log). When a tool mutates data, the returned rows
 * replace the store, so the table, KPIs and charts update in the same tick,
 * and the reply carries a receipt computed by diffing the store.
 */
export function ChatPanel({ className }: { className?: string }) {
  const mounted = useMounted();
  const messages = useChatStore((s) => s.messages);
  const addMessage = useChatStore((s) => s.addMessage);
  const input = useChatStore((s) => s.input);
  const setInput = useChatStore((s) => s.setInput);
  const pendingPrompt = useChatStore((s) => s.pendingPrompt);
  const clearPendingPrompt = useChatStore((s) => s.clearPendingPrompt);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  /** Undo payloads live in memory only: after a reload, older receipts
   * can't be undone (they might overwrite newer changes). */
  const [undoById, setUndoById] = useState<Record<string, UndoRequest[]>>({});

  const visible = mounted ? messages : [];

  useEffect(() => {
    const el = scrollRef.current;
    if (!el || visible.length === 0) return;
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  }, [visible.length]);

  // Row "Ask the copilot" → focus the prefilled composer, caret at the end.
  useEffect(() => {
    if (pendingPrompt === null) return;
    const el = inputRef.current;
    if (el) {
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
      autosize(el);
    }
    clearPendingPrompt();
  }, [pendingPrompt, clearPendingPrompt]);

  const send = useMutation({
    mutationFn: async ({ text, context }: { text: string; context: ChatMessage[] }) => {
      const before = {
        transactions: useAppStore.getState().transactions,
        ruleIds: new Set(useAppStore.getState().rules.map((rule) => rule.id)),
      };
      const { filterState, lastResultRows } = useChatStore.getState();
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: text,
          context: context.map(({ role, content }) => ({ role, content })),
          filterState,
          lastResultRows,
          transactionIds: before.transactions.map((txn) => txn.id),
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        // 502 = every model in the provider chain failed. Say what the user
        // most needs to know: nothing was changed, and it's worth a retry.
        throw new Error(
          res.status === 502
            ? 'No model could answer just now. Nothing was changed. Try again in a moment.'
            : res.status >= 500
              ? 'The copilot hit a problem. Nothing was changed.'
              : (json?.error ?? 'The copilot couldn’t answer that.'),
        );
      }
      return { data: json as ChatResponse, before };
    },
    onSuccess: ({ data, before }) => {
      const app = useAppStore.getState();
      let receipt: ChatReceipt | undefined;
      let undo: UndoRequest[] | null = null;

      const changes = data.transactions ? diffTransactions(before.transactions, data.transactions) : [];
      const newRules = data.rules ? data.rules.filter((rule) => !before.ruleIds.has(rule.id)) : [];
      if (data.transactions) app.setTransactions(data.transactions);
      if (data.rules) app.setRules(data.rules);
      if (changes.length > 0) app.markChanged(changes.map((change) => change.id));
      if (changes.length > 0 || newRules.length > 0) {
        receipt = {
          summary: summarizeChanges(changes),
          ids: changes.map((change) => change.id),
          rules: newRules.map((rule) => ({ pattern: rule.vendorPattern, category: rule.category })),
        };
        if (newRules.length === 0 && changes.length > 0) undo = undoRequests(changes);
      }

      if (data.filterState) useChatStore.getState().setFilterState(data.filterState);
      if (data.lastResultRows !== undefined) useChatStore.getState().setLastResultRows(data.lastResultRows);

      const id = crypto.randomUUID();
      addMessage({
        id,
        role: 'assistant',
        content: data.reply,
        rowIds: data.lastResultRows?.map((row) => row.id),
        receipt,
      });
      // Only the newest change is undoable.
      setUndoById(undo ? { [id]: undo } : {});
    },
    onError: (error, { text }) => {
      addMessage({
        id: crypto.randomUUID(),
        role: 'assistant',
        content: error.message,
        error: true,
        retryText: text,
      });
    },
  });

  const submit = (raw: string) => {
    const text = raw.trim();
    if (text.length === 0 || send.isPending) return;
    // Short-term context: the previous successful exchange only.
    const prev = messages.at(-2);
    const last = messages.at(-1);
    const context =
      prev?.role === 'user' && last?.role === 'assistant' && !last.error ? [prev, last] : [];
    addMessage({ id: crypto.randomUUID(), role: 'user', content: text });
    setInput('');
    if (inputRef.current) inputRef.current.style.height = '';
    send.mutate({ text, context });
  };

  return (
    <section className={cn('flex min-h-0 flex-col', className)}>
      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4">
        {visible.length === 0 && !send.isPending ? (
          <EmptyState onPick={submit} />
        ) : (
          <ol className="space-y-5">
            {visible.map((message) => (
              <MessageItem
                key={message.id}
                message={message}
                undo={undoById[message.id] ?? null}
                onUndone={() => setUndoById({})}
                onRetry={submit}
                retryDisabled={send.isPending}
              />
            ))}
            {send.isPending && (
              <li>
                <ThinkingLine />
              </li>
            )}
          </ol>
        )}
      </div>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          submit(input);
        }}
        className="shrink-0 border-t border-border p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] lg:pb-3"
      >
        <div className="flex items-end gap-2 rounded-lg border border-border-strong bg-background px-3 py-2 transition-colors focus-within:border-muted-foreground/60">
          <textarea
            ref={inputRef}
            value={input}
            rows={1}
            onChange={(event) => {
              setInput(event.target.value);
              autosize(event.target);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                submit(input);
              }
            }}
            maxLength={2000}
            placeholder="Ask, or correct a category…"
            aria-label="Message the copilot"
            className="max-h-[140px] min-h-6 flex-1 resize-none bg-transparent py-0.5 text-[13.5px] leading-6 text-foreground outline-none placeholder:text-subtle"
          />
          <button
            type="submit"
            aria-label="Send"
            disabled={send.isPending || input.trim().length === 0}
            className="pressable grid size-7 shrink-0 place-items-center rounded-md bg-accent text-accent-foreground transition-opacity disabled:opacity-30"
          >
            <ArrowUp className="size-4" strokeWidth={2.2} />
          </button>
        </div>
        <p className="mt-1.5 hidden px-1 text-[11px] text-subtle lg:block">
          Enter to send · Shift+Enter for a new line
        </p>
      </form>
    </section>
  );
}

function autosize(el: HTMLTextAreaElement) {
  el.style.height = 'auto';
  el.style.height = `${Math.min(el.scrollHeight, COMPOSER_MAX_PX)}px`;
}

function EmptyState({ onPick }: { onPick: (text: string) => void }) {
  return (
    <div className="flex h-full flex-col justify-end pb-2">
      <h3 className="page-title text-[22px] leading-tight">Ask about your money, or teach it.</h3>
      <p className="mt-2 text-[13px] text-muted-foreground">
        Tell it once that a vendor is food or rent and it remembers for every
        future statement.
      </p>
      <ul className="mt-5 space-y-1.5">
        {SUGGESTIONS.map((text) => (
          <li key={text}>
            <button
              type="button"
              onClick={() => onPick(text)}
              className="pressable w-full rounded-lg border border-border bg-background/50 px-3 py-2.5 text-left text-[13px] text-muted-foreground transition-colors hover:border-border-strong hover:text-foreground"
            >
              {text}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function MessageItem({
  message,
  undo,
  onUndone,
  onRetry,
  retryDisabled,
}: {
  message: ChatMessage;
  undo: UndoRequest[] | null;
  onUndone: () => void;
  onRetry: (text: string) => void;
  retryDisabled: boolean;
}) {
  if (message.role === 'user') {
    return (
      <motion.li
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.15, ease: [0.22, 1, 0.36, 1] }}
        className="ml-8 flex justify-end"
      >
        <p className="rounded-lg rounded-br-sm bg-raised px-3 py-2 text-[13.5px] leading-relaxed whitespace-pre-wrap break-words">
          {message.content}
        </p>
      </motion.li>
    );
  }

  return (
    <motion.li
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
      className="text-[13.5px] leading-relaxed"
    >
      {message.error ? (
        <div className="rounded-lg border border-border bg-raised px-3 py-2.5">
          <p className="flex gap-2">
            <CircleAlert aria-hidden className="mt-[3px] size-3.5 shrink-0 text-negative" strokeWidth={2} />
            <span>{message.content}</span>
          </p>
          {message.retryText && (
            <button
              type="button"
              disabled={retryDisabled}
              onClick={() => onRetry(message.retryText!)}
              className="pressable mt-1.5 ml-5.5 inline-flex items-center gap-1 text-[12.5px] font-medium text-accent hover:text-accent/80 disabled:opacity-50"
            >
              <RotateCcw className="size-3.5" strokeWidth={1.8} />
              Try again
            </button>
          )}
        </div>
      ) : (
        <div className="text-foreground/95">
          <RichText text={message.content} />
        </div>
      )}
      {message.receipt && (
        <ChangeReceipt receipt={message.receipt} undo={undo} onUndone={onUndone} />
      )}
      {message.rowIds && message.rowIds.length > 0 && <ResultRows rowIds={message.rowIds} />}
    </motion.li>
  );
}
