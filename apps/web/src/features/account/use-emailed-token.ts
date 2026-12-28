import { useLocation, useNavigate } from '@tanstack/react-router';
import { useEffect, useState } from 'react';

/**
 * The token of the link that opened this page, `#token=…` (`EMAIL_LINK_PATHS`), or null without one.
 *
 * It is removed from the address at once: it must not be read on the screen, nor found by going back.
 * Only this page keeps it, in memory: after a reload, the link of the email has to be opened again.
 */
export function useEmailedToken(): string | null {
  const received = useLocation({
    select: ({ hash }) => new URLSearchParams(hash).get('token') || null,
  });
  const navigate = useNavigate();
  const [token, setToken] = useState(received);

  // Another link may be opened while this page is there: the browser only changes the fragment.
  if (received !== null && received !== token) {
    setToken(received);
  }

  useEffect(() => {
    if (received !== null) {
      void navigate({ to: '.', hash: '', replace: true });
    }
  }, [received, navigate]);

  return token;
}
