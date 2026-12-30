import type { ReactNode } from 'react';

interface LineButtonProps {
  /** Its name for a screen reader, which has the text in it. */
  readonly label: string;
  readonly onClick: () => void;
  readonly children: ReactNode;
}

/**
 * A text that makes a button of the whole line of a list, which must be `relative`. The other buttons of the line are
 * `relative` too, and come after it: they stay above.
 */
export function LineButton({ label, onClick, children }: LineButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="cursor-pointer text-start wrap-anywhere outline-none after:absolute after:inset-0 after:-outline-offset-2 after:outline-ring focus-visible:after:outline-2"
    >
      {children}
    </button>
  );
}
