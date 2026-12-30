import { useEffect, useState } from 'react';

/** Long enough to type the next letter. */
const PAUSE_MS = 300;

/** The value once it has stopped changing: a search is sent for a word, not for each of its letters. */
export function useSettled(value: string): string {
  const [settled, setSettled] = useState(value);

  useEffect(() => {
    const timer = setTimeout(() => {
      setSettled(value);
    }, PAUSE_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [value]);

  return settled;
}
