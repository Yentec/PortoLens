import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';

/**
 * Call it once the API has opened or closed a session: it forgets everything that was loaded for the
 * previous user, then opens the page of the application at this address. Without a page, the current one stays.
 */
export function useChangeSession() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  return (to?: string): void => {
    queryClient.clear();
    if (to !== undefined) {
      void navigate({ href: to, replace: true });
    }
  };
}
