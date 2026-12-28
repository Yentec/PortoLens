import { meResponseSchema } from '@portolens/contracts';
import { queryOptions } from '@tanstack/react-query';

import { apiFetch } from '../../api/api-fetch';

/** Who is signed in, and their workspaces. Rejects with a 401 `UNAUTHENTICATED` when nobody is. */
export const meQuery = queryOptions({
  queryKey: ['me'],
  queryFn: ({ signal }) => apiFetch(meResponseSchema, '/api/v1/me', { signal }),
});
