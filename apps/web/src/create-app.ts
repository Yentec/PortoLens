import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query';
import type { RouterHistory } from '@tanstack/react-router';

import { retryQuery } from './api/retry-query';
import { isUnauthenticated } from './features/session/is-unauthenticated';
import { toSignIn } from './features/session/requested-page';
import { createAppRouter } from './router';

/**
 * What lives as long as the page: the server-state cache shared by every screen (ADR 0012) and the
 * router. Created outside of React, which may run a component twice.
 */
export function createApp(history?: RouterHistory) {
  /** The session has ended, whatever call found out: nothing it had loaded may stay (ADR 0036). */
  const leaveWithoutSession = (error: Error) => {
    if (isUnauthenticated(error)) {
      queryClient.clear();
      void router.navigate(toSignIn(router.history.location));
    }
  };

  const queryClient = new QueryClient({
    queryCache: new QueryCache({ onError: leaveWithoutSession }),
    mutationCache: new MutationCache({ onError: leaveWithoutSession }),
    defaultOptions: {
      queries: {
        // Financial data: consider it fresh for 30 s.
        staleTime: 30_000,
        retry: retryQuery,
      },
    },
  });
  const router = createAppRouter(queryClient, history);

  return { queryClient, router };
}
