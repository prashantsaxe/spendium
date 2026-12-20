'use client';

import { Dialog as DialogPrimitive } from '@base-ui/react/dialog';
import { XIcon } from 'lucide-react';
import { useRef } from 'react';
import { cn } from 'cn';
import { Button } from '@/components/ui/button';
import { DialogOverlay, DialogPortal } from '@/components/ui/dialog';

/**
 * A drawer for "everything behind this number": a right-hand panel on
 * desktop, a bottom sheet on phones. Same primitive as Dialog (focus trap,
 * Esc, backdrop click, scroll lock), with the copilot dock's slide curve.
 * Slides on transform only; exits are quicker than enters.
 */
function Sheet({ ...props }: DialogPrimitive.Root.Props) {
  return <DialogPrimitive.Root {...props} />;
}

function SheetContent({
  className,
  children,
  ...props
}: DialogPrimitive.Popup.Props) {
  // Focus lands on the panel itself, not the close button, so opening it with
  // a click doesn't light up a focus ring; Tab still reaches the controls.
  const popup = useRef<HTMLDivElement>(null);
  return (
    <DialogPortal>
      <DialogOverlay />
      <DialogPrimitive.Popup
        ref={popup}
        initialFocus={popup}
        tabIndex={-1}
        data-slot="sheet-content"
        className={cn(
          'fixed z-50 flex flex-col bg-surface text-popover-foreground outline-none',
          'transition-[translate] duration-350 ease-drawer will-change-transform motion-reduce:transition-none',
          'data-ending-style:duration-200',
          // phones: bottom sheet
          'inset-x-0 bottom-0 h-[88dvh] rounded-t-[14px] border-t border-border-strong shadow-(--shadow-float)',
          'data-starting-style:translate-y-full data-ending-style:translate-y-full',
          // desktop: right drawer
          'lg:inset-x-auto lg:top-0 lg:right-0 lg:h-dvh lg:w-[440px] lg:rounded-none lg:border-t-0 lg:border-l',
          'lg:data-starting-style:translate-y-0 lg:data-ending-style:translate-y-0',
          'lg:data-starting-style:translate-x-full lg:data-ending-style:translate-x-full',
          className,
        )}
        {...props}
      >
        {/* Grabber (phones only) */}
        <div className="flex justify-center pt-2 lg:hidden" aria-hidden>
          <span className="h-1 w-9 rounded-full bg-border-strong" />
        </div>
        {children}
      </DialogPrimitive.Popup>
    </DialogPortal>
  );
}

function SheetHeader({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="sheet-header"
      className={cn('relative shrink-0 border-b border-border px-5 pt-4 pb-4 pr-14 lg:pt-5', className)}
      {...props}
    />
  );
}

function SheetClose({ className }: { className?: string }) {
  return (
    <DialogPrimitive.Close
      data-slot="sheet-close"
      render={
        <Button
          variant="ghost"
          size="icon-sm"
          className={cn('absolute top-3 right-3 text-muted-foreground lg:top-4', className)}
        />
      }
    >
      <XIcon width={16} height={16} strokeWidth={1.5} />
      <span className="sr-only">Close</span>
    </DialogPrimitive.Close>
  );
}

function SheetTitle({ className, ...props }: DialogPrimitive.Title.Props) {
  return (
    <DialogPrimitive.Title
      data-slot="sheet-title"
      className={cn('font-heading text-[17px] leading-tight font-medium', className)}
      {...props}
    />
  );
}

function SheetDescription({ className, ...props }: DialogPrimitive.Description.Props) {
  return (
    <DialogPrimitive.Description
      data-slot="sheet-description"
      className={cn('text-[13px] text-muted-foreground', className)}
      {...props}
    />
  );
}

export { Sheet, SheetClose, SheetContent, SheetDescription, SheetHeader, SheetTitle };
