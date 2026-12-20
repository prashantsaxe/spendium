'use client';

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { UploadFlow } from '@/components/upload/upload-flow';

/** Upload from anywhere in the app (top bar). Closing the dialog mid-upload
 * is fine: the upload keeps going, its rows still land in the store, and a
 * toast says when it's done. */
export function UploadDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="page-title text-[22px]">Upload a statement</DialogTitle>
          <DialogDescription>
            Spendium sorts every transaction and asks you only about the ones it can&rsquo;t place.
          </DialogDescription>
        </DialogHeader>
        <UploadFlow onFinished={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}
