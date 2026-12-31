import { Dialog as BaseDialog } from '@base-ui/react/dialog';
import type { ReactNode, RefObject } from 'react';

interface DialogProps {
  readonly title: string;
  /** What has the focus from the start: the first field otherwise. */
  readonly initialFocus?: RefObject<HTMLElement | null>;
  /** The user leaves with Escape, or a press outside: stop rendering the dialog. */
  readonly onClose: () => void;
  readonly children: ReactNode;
}

/**
 * Open for as long as it is rendered. It keeps the keyboard inside, then gives the focus back to the button
 * that opened it.
 */
export function Dialog({ title, initialFocus, onClose, children }: DialogProps) {
  return (
    <BaseDialog.Root
      open
      onOpenChange={(isOpen) => {
        if (!isOpen) {
          onClose();
        }
      }}
    >
      <BaseDialog.Portal>
        <BaseDialog.Backdrop className="fixed inset-0 bg-backdrop backdrop-blur-xs transition-opacity starting:opacity-0" />
        <BaseDialog.Popup
          initialFocus={initialFocus}
          className="fixed top-1/2 left-1/2 max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md -translate-1/2 space-y-4 overflow-y-auto rounded-xl border border-border bg-card p-6 shadow-lg transition starting:opacity-0 motion-safe:starting:scale-95"
        >
          <BaseDialog.Title className="text-lg font-semibold tracking-tight">
            {title}
          </BaseDialog.Title>
          {children}
        </BaseDialog.Popup>
      </BaseDialog.Portal>
    </BaseDialog.Root>
  );
}

/** The buttons at the end of a dialog: the way out first, then what it is for. */
export function DialogActions({ children }: { readonly children: ReactNode }) {
  return (
    <div className="-mx-6 -mb-6 flex flex-wrap justify-end gap-3 border-t border-border bg-muted px-6 py-4">
      {children}
    </div>
  );
}
