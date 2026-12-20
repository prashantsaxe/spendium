'use client';

import { Toast } from '@base-ui/react/toast';
import { X } from 'lucide-react';

/**
 * Toasts rise from the bottom-left of the page (clear of the copilot dock
 * and the bulk-action bar), stack with a peek, expand on hover, and pause
 * while hovered or the tab is hidden (Base UI handles both). Motion: rise in
 * with a cross-blur, out faster than in (transitions.dev toast).
 */
export function Toaster() {
  return (
    <Toast.Portal>
      <Toast.Viewport className="t-toast-viewport">
        <ToastList />
      </Toast.Viewport>
    </Toast.Portal>
  );
}

function ToastList() {
  const { toasts } = Toast.useToastManager();
  return toasts.map((toast) => (
    <Toast.Root key={toast.id} toast={toast} className="t-toast">
      <Toast.Content className="t-toast-content">
        <div className="min-w-0 flex-1">
          <Toast.Title className="text-[13px] leading-snug font-medium text-foreground data-[type=error]:text-negative" />
          <Toast.Description className="mt-0.5 text-[12px] leading-snug text-muted-foreground" />
        </div>
        <Toast.Action className="pressable h-7 shrink-0 rounded-md bg-accent-soft px-2.5 text-[12px] font-medium text-accent transition-colors hover:bg-accent/20" />
        <Toast.Close
          aria-label="Dismiss"
          className="grid size-6 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-raised hover:text-foreground"
        >
          <X className="size-3.5" strokeWidth={1.8} />
        </Toast.Close>
      </Toast.Content>
    </Toast.Root>
  ));
}
