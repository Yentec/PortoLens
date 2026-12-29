import { CircleCheckIcon } from 'lucide-react';
import { type ReactElement, useEffect, useEffectEvent, useRef, useState } from 'react';

/** Long enough for one short sentence. The pointer moved onto a message keeps it. */
const SHOWN_FOR_MS = 3000;

interface Message {
  readonly id: number;
  readonly text: string;
}

interface Outcome {
  /** To render at the end of the page. The messages are over it, at the bottom of the window. */
  readonly outcome: ReactElement;
  readonly tell: (text: string) => void;
}

/** Says what has just been done, for a moment. The messages pile up, the last one at the bottom. */
export function useOutcome(): Outcome {
  const [messages, setMessages] = useState<readonly Message[]>([]);
  const count = useRef(0);

  return {
    outcome: (
      // Not atomic: a screen reader reads the new message, not the whole pile again.
      <div
        role="status"
        aria-atomic={false}
        className="pointer-events-none fixed inset-x-4 bottom-20 flex flex-col items-center gap-2 md:start-auto md:end-6 md:bottom-6 md:items-end"
      >
        {messages.map(({ id, text }) => (
          <OutcomeMessage
            key={id}
            text={text}
            onEnd={() => {
              setMessages((shown) => shown.filter((message) => message.id !== id));
            }}
          />
        ))}
      </div>
    ),
    tell: (text) => {
      count.current += 1;
      const message = { id: count.current, text };
      setMessages((shown) => [...shown, message]);
    },
  };
}

function OutcomeMessage({ text, onEnd }: { readonly text: string; readonly onEnd: () => void }) {
  const [isKept, setIsKept] = useState(false);
  const end = useEffectEvent(onEnd);

  // The button that was pressed may have gone with the change. Nothing has the focus then, and the keyboard
  // would start again from the top of the document. Not the message: it is about to go too.
  useEffect(() => {
    if (document.activeElement === document.body) {
      document.querySelector('h1')?.focus({ preventScroll: true });
    }
  }, []);

  useEffect(() => {
    if (isKept) {
      return;
    }
    const timer = setTimeout(end, SHOWN_FOR_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [isKept]);

  return (
    <p
      // Not `onPointerEnter`: a message that appears under a pointer at rest would never go.
      onPointerMove={() => {
        setIsKept(true);
      }}
      onPointerLeave={() => {
        setIsKept(false);
      }}
      className="pointer-events-auto flex max-w-sm gap-2 rounded-lg border border-border bg-card px-4 py-3 text-sm wrap-anywhere shadow-lg transition starting:opacity-0 motion-safe:starting:translate-y-2"
    >
      <CircleCheckIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-link" />
      <span>{text}</span>
    </p>
  );
}
