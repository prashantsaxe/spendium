import { Toast } from '@base-ui/react/toast';

/** One global toast manager: callable from mutation callbacks and stores,
 * rendered by <Toaster /> inside Providers. */
export const toastManager = Toast.createToastManager();

export function notify(
  title: string,
  options: {
    description?: string;
    undo?: () => void;
    tone?: 'error';
    /** Runs when the toast goes for any reason (timeout, dismiss, Undo). */
    onClose?: () => void;
  } = {},
) {
  const id = toastManager.add({
    title,
    description: options.description,
    type: options.tone,
    priority: options.tone === 'error' ? 'high' : 'low',
    timeout: options.undo ? 8000 : 4000,
    onClose: options.onClose,
    actionProps: options.undo
      ? {
          children: 'Undo',
          onClick: () => {
            // Undo first, so an onClose that commits sees it was undone.
            options.undo?.();
            toastManager.close(id);
          },
        }
      : undefined,
  });
  return id;
}
