import { AlertDialog } from '@base-ui/react/alert-dialog';
import type { ReactNode } from 'react';

import { Alert } from './alert';
import { Button } from './button';
import { DialogActions } from './dialog';

interface ConfirmDialogProps {
  /** The question. */
  readonly title: string;
  /** What happens then. */
  readonly children: ReactNode;
  /** Says what stays as it is, never "Cancel": one would not know what is cancelled. */
  readonly cancelLabel: string;
  readonly onCancel: () => void;
  readonly confirmLabel: string;
  readonly onConfirm: () => void;
  /** While what was confirmed is being done. */
  readonly isPending?: boolean;
  /** Why it could not be done. The question stays, to try again. */
  readonly problem?: string | undefined;
}

/** Before something that cannot be undone. Open for as long as it is rendered; Escape does nothing of it. */
export function ConfirmDialog({
  title,
  children,
  cancelLabel,
  onCancel,
  confirmLabel,
  onConfirm,
  isPending = false,
  problem,
}: ConfirmDialogProps) {
  return (
    <AlertDialog.Root
      open
      onOpenChange={(isOpen) => {
        if (!isOpen) {
          onCancel();
        }
      }}
    >
      <AlertDialog.Portal>
        {/* Over another dialog too: Base UI leaves out the backdrop of the second one. */}
        <AlertDialog.Backdrop forceRender className="fixed inset-0 bg-backdrop" />
        <AlertDialog.Popup className="fixed top-1/2 left-1/2 max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-sm -translate-1/2 space-y-4 overflow-y-auto rounded-xl border border-border bg-card p-6 shadow-lg transition starting:opacity-0">
          <AlertDialog.Title className="text-lg font-semibold tracking-tight">
            {title}
          </AlertDialog.Title>
          <AlertDialog.Description className="text-sm">{children}</AlertDialog.Description>
          {problem !== undefined && <Alert>{problem}</Alert>}
          <DialogActions>
            <Button onClick={onCancel}>{cancelLabel}</Button>
            <Button
              variant="primary"
              isPending={isPending}
              onClick={() => {
                // Once: a second press would share the request, and say twice that it is done.
                if (!isPending) {
                  onConfirm();
                }
              }}
            >
              {confirmLabel}
            </Button>
          </DialogActions>
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
