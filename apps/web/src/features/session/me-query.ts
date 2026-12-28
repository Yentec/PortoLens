import { type MeResponse, meResponseSchema } from '@portolens/contracts';
import { queryOptions } from '@tanstack/react-query';

import { apiFetch } from '../../api/api-fetch';

/** Who is signed in, and their workspaces. Rejects with a 401 `UNAUTHENTICATED` when nobody is. */
export function fetchMe(signal: AbortSignal): Promise<MeResponse> {
  return apiFetch(meResponseSchema, '/api/v1/me', { signal });
}

/** For the pages that need a session: a 401 empties the cache and opens the sign-in page. */
export const meQuery = queryOptions({
  queryKey: ['me'],
  queryFn: ({ signal }) => fetchMe(signal),
});
