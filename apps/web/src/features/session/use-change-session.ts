import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';

/**
 * Call it once the API has opened or closed a session: it forgets everything that was loaded for the
 * previous user, then opens a page that suits the new one. Without a page, the current one stays.
 */
export function useChangeSession() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  return (to?: '/' | '/sign-in'): void => {
    queryClient.clear();
    if (to !== undefined) {
      void navigate({ to, replace: true });
    }
  };
}
