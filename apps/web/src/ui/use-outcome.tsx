import { type ReactElement, useEffect, useRef, useState } from 'react';

interface Outcome {
  /** To render at the end of the page: it stays at the bottom of the window when the page is longer. */
  readonly outcome: ReactElement;
  readonly tell: (text: string) => void;
}

/** Says what has just been done, which a screen reader reads too. */
export function useOutcome(): Outcome {
  const element = useRef<HTMLParagraphElement>(null);
  // An object: the same words twice are two messages.
  const [message, setMessage] = useState({ text: '' });

  // The button that was pressed may have gone with the change. Nothing has the focus then, and the keyboard
  // would start again from the top of the page.
  useEffect(() => {
    if (message.text !== '' && document.activeElement === document.body) {
      element.current?.focus({ preventScroll: true });
    }
  }, [message]);

  return {
    outcome: (
      <p
        ref={element}
        role="status"
        tabIndex={-1}
        className="sticky bottom-16 bg-background py-3 outline-none empty:hidden md:bottom-0"
      >
        {message.text}
      </p>
    ),
    tell: (text) => {
      setMessage({ text });
    },
  };
}
