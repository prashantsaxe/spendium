'use client';

import { MessageSquareText, Trash, X } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import type { Transaction } from '@/db/schema';
import { useTransactionEdits } from '@/hooks/use-transaction-edits';
import { askAboutRowPrompt } from '@/lib/copilot-prompts';
import { deleteWithUndo } from '@/lib/delete-with-undo';
import { formatInr } from '@/lib/format';
import { useChatStore } from '@/store/use-chat-store';
import { SettlementDetail } from './settlement-bits';

/**
 * The expanded half of a row: the full bank narration (raw, never
 * prettified), notes and tags editable in place, and row actions. Notes save
 * on blur; tags save as you add or remove them.
 */
export function RowDetail({ txn }: { txn: Transaction }) {
  const edit = useTransactionEdits();
  const setPendingPrompt = useChatStore((s) => s.setPendingPrompt);
  const [note, setNote] = useState(txn.userNotes ?? '');
  const [tagDraft, setTagDraft] = useState('');

  const saveNote = () => {
    const next = note.trim();
    if (next === (txn.userNotes ?? '')) return;
    edit.mutate({
      body: { ids: [txn.id], userNotes: next === '' ? null : next },
      message: next === '' ? 'Note removed' : 'Note saved',
      undoable: false,
    });
  };

  const setTags = (tags: string[]) =>
    edit.mutate({ body: { ids: [txn.id], tags }, message: '', undoable: false });

  const addTag = () => {
    const tag = tagDraft.trim().replace(/,$/, '').trim();
    setTagDraft('');
    const exists = txn.tags.some((t) => t.toLowerCase() === tag.toLowerCase());
    if (!tag || exists || txn.tags.length >= 12) return;
    setTags([...txn.tags, tag]);
  };

  return (
    <div className="grid gap-5 py-1 sm:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
      <div className="min-w-0 space-y-4">
        <Field label="Bank narration">
          <p className="text-[13px] leading-relaxed break-all text-foreground/90 select-text">
            {txn.particulars}
          </p>
        </Field>
        <Field label="Note" htmlFor={`note-${txn.id}`}>
          <textarea
            id={`note-${txn.id}`}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            onBlur={saveNote}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault();
                event.currentTarget.blur();
              }
            }}
            maxLength={500}
            rows={2}
            placeholder="Add a note, e.g. “split with Riya”"
            className="w-full resize-none rounded-md border border-border bg-background px-2.5 py-2 text-[13px] text-foreground outline-none placeholder:text-subtle focus:border-border-strong focus-visible:ring-3 focus-visible:ring-ring/40"
          />
        </Field>
      </div>

      <div className="min-w-0 space-y-4">
        <Field label="Tags" htmlFor={`tags-${txn.id}`}>
          <div className="flex min-h-9 flex-wrap items-center gap-1.5 rounded-md border border-border bg-background px-1.5 py-1.5 focus-within:border-border-strong">
            {txn.tags.map((tag) => (
              <span
                key={tag}
                className="inline-flex h-6 items-center gap-1 rounded-full bg-raised pr-1 pl-2.5 text-[12px] text-foreground"
              >
                {tag}
                <button
                  type="button"
                  aria-label={`Remove tag ${tag}`}
                  onClick={() => setTags(txn.tags.filter((t) => t !== tag))}
                  className="grid size-4 place-items-center rounded-full text-muted-foreground hover:bg-border-strong hover:text-foreground"
                >
                  <X className="size-3" strokeWidth={2} />
                </button>
              </span>
            ))}
            <input
              id={`tags-${txn.id}`}
              value={tagDraft}
              onChange={(event) => setTagDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ',') {
                  event.preventDefault();
                  addTag();
                } else if (event.key === 'Backspace' && tagDraft === '' && txn.tags.length > 0) {
                  setTags(txn.tags.slice(0, -1));
                }
              }}
              onBlur={addTag}
              maxLength={32}
              placeholder={txn.tags.length === 0 ? 'trip, college…' : ''}
              className="h-6 min-w-20 flex-1 bg-transparent px-1 text-[13px] outline-none placeholder:text-subtle"
            />
          </div>
        </Field>
        <SettlementDetail txn={txn} />
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            className="border-border bg-surface"
            onClick={() => setPendingPrompt(askAboutRowPrompt(txn))}
          >
            <MessageSquareText strokeWidth={1.6} />
            Ask the copilot
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="text-muted-foreground hover:text-negative"
            onClick={() =>
              deleteWithUndo({ ids: [txn.id], title: `${formatInr(txn.amount)} transaction deleted` })
            }
          >
            <Trash strokeWidth={1.6} />
            Delete
          </Button>
        </div>
      </div>

    </div>
  );
}

function Field({
  label,
  htmlFor,
  children,
}: {
  label: string;
  htmlFor?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      {htmlFor ? (
        <label htmlFor={htmlFor} className="block text-[12px] text-muted-foreground">
          {label}
        </label>
      ) : (
        <p className="text-[12px] text-muted-foreground">{label}</p>
      )}
      {children}
    </div>
  );
}
