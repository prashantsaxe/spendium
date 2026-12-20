'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { FileText, Files, Trash } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { countLabel, deleteWithUndo } from '@/lib/delete-with-undo';
import { formatDay, formatFullDay } from '@/lib/format';
import { useAppStore } from '@/store/use-app-store';
import { ConfirmDelete } from './confirm-delete';

interface Upload {
  id: string;
  uploadedAt: string;
}

/** Rows per upload from the live store, so a delete shows at once. */
function useUploadGroups() {
  const transactions = useAppStore((s) => s.transactions);
  return useMemo(() => {
    const groups = new Map<string, { ids: string[]; first: string; last: string }>();
    for (const t of transactions) {
      const g = groups.get(t.statementId);
      if (!g) groups.set(t.statementId, { ids: [t.id], first: t.date, last: t.date });
      else {
        g.ids.push(t.id);
        if (t.date < g.first) g.first = t.date;
        if (t.date > g.last) g.last = t.date;
      }
    }
    return groups;
  }, [transactions]);
}

function uploadedLabel(iso: string): string {
  const d = new Date(iso);
  const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const time = d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
  return `${formatFullDay(day)}, ${time}`;
}

/**
 * Your uploads, newest first: delete one statement's rows (the fix for an
 * upload done twice), or every transaction at once. Statements stay listed
 * only while they still have rows.
 */
export function UploadsDialog() {
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState<
    { kind: 'upload'; id: string; ids: string[]; label: string } | { kind: 'all' } | null
  >(null);
  const queryClient = useQueryClient();
  const groups = useUploadGroups();
  const allIds = useAppStore((s) => s.transactions).map((t) => t.id);

  const uploads = useQuery({
    queryKey: ['uploads'],
    enabled: open,
    queryFn: async (): Promise<Upload[]> => {
      const res = await fetch('/api/statements');
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(json?.error ?? 'Could not load your uploads.');
      return json.uploads;
    },
  });

  const listed = (uploads.data ?? []).filter((u) => groups.has(u.id));

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button variant="outline" size="sm" className="h-8 border-border bg-surface text-muted-foreground hover:text-foreground" />
        }
      >
        <Files strokeWidth={1.6} />
        Uploads
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Your uploads</DialogTitle>
          <DialogDescription>
            Delete a statement’s transactions, say one you uploaded twice. Your rules are kept either way.
          </DialogDescription>
        </DialogHeader>

        {uploads.isPending ? (
          <p className="text-[13px] text-muted-foreground">Loading…</p>
        ) : uploads.isError ? (
          <p role="alert" className="text-[13px] text-negative">
            {uploads.error.message}
          </p>
        ) : listed.length === 0 ? (
          <p className="text-[13px] text-muted-foreground">No uploads with transactions.</p>
        ) : (
          <ul className="-mx-1 max-h-72 divide-y divide-border overflow-y-auto">
            {listed.map((u) => {
              const g = groups.get(u.id)!;
              const span = g.first === g.last ? formatDay(g.first) : `${formatDay(g.first)} – ${formatDay(g.last)}`;
              return (
                <li key={u.id} className="flex items-center gap-3 px-1 py-2.5">
                  <FileText aria-hidden className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.6} />
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px]">{span}</p>
                    <p className="text-[12px] text-subtle tabular-nums">
                      {countLabel(g.ids.length)} · uploaded {uploadedLabel(u.uploadedAt)}
                    </p>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Delete the upload covering ${span}`}
                    className="text-muted-foreground hover:text-negative"
                    onClick={() => setConfirm({ kind: 'upload', id: u.id, ids: g.ids, label: span })}
                  >
                    <Trash strokeWidth={1.6} />
                  </Button>
                </li>
              );
            })}
          </ul>
        )}

        {allIds.length > 0 && (
          <div className="flex items-center justify-between gap-3 border-t border-border pt-3">
            <p className="text-[12px] text-muted-foreground">Start over: delete every transaction.</p>
            <Button variant="destructive" size="sm" onClick={() => setConfirm({ kind: 'all' })}>
              Delete all
            </Button>
          </div>
        )}

        <ConfirmDelete
          open={confirm !== null}
          onOpenChange={(next) => !next && setConfirm(null)}
          title={
            confirm?.kind === 'upload'
              ? `Delete the ${confirm.label} upload?`
              : `Delete all ${countLabel(allIds.length)}?`
          }
          description={
            confirm?.kind === 'upload'
              ? `Its ${countLabel(confirm.ids.length)} are removed from every total. You can undo for a few seconds afterwards.`
              : 'Every total and chart starts from zero. Your rules stay, so a re-upload sorts itself. You can undo for a few seconds afterwards.'
          }
          confirmLabel={confirm?.kind === 'upload' ? `Delete ${countLabel(confirm.ids.length)}` : 'Delete everything'}
          onConfirm={() => {
            if (!confirm) return;
            const refresh = () => queryClient.invalidateQueries({ queryKey: ['uploads'] });
            if (confirm.kind === 'upload') {
              deleteWithUndo({
                ids: confirm.ids,
                statementId: confirm.id,
                title: `Upload deleted (${countLabel(confirm.ids.length)})`,
                onDeleted: refresh,
              });
            } else {
              deleteWithUndo({ ids: allIds, title: `All ${countLabel(allIds.length)} deleted`, onDeleted: refresh });
              setOpen(false);
            }
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
