import { type ReactNode, useId, useLayoutEffect, useRef } from 'react';

interface DialogProps {
  readonly title: string;
  /** The user leaves with Escape: stop rendering the dialog. */
  readonly onClose: () => void;
  readonly children: ReactNode;
}

/**
 * Open for as long as it is rendered. The browser keeps the keyboard inside, then gives the focus back to
 * the button that opened it.
 */
export function Dialog({ title, onClose, children }: DialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  // Before React removes the element: the browser gives the focus back only when it closes the dialog.
  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => {
      element?.close();
    };
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onClose={() => {
        // In development, React runs the effect twice: the dialog is open again when this event arrives.
        if (dialog.current?.open === false) {
          onClose();
        }
      }}
      className="m-auto w-[calc(100%-2rem)] max-w-md space-y-4 rounded-lg border border-line bg-page p-6 text-ink backdrop:bg-backdrop"
    >
      <h2 id={titleId} className="text-xl font-semibold">
        {title}
      </h2>
      {children}
    </dialog>
  );
}
