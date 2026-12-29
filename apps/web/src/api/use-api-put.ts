import { useMutation, useQueryClient } from '@tanstack/react-query';

import { type ApiPath, apiFetch, type ResponseSchema } from './api-fetch';
import { refreshWorkspace } from './refresh-workspace';
import { retryWrite } from './retry-write';

/**
 * Changes an entity with a PUT, unless it has changed since the version that the user sees (ADR 0038). It
 * needs no idempotency key: the API answers 200 to a change that is already made.
 */
export function useApiPut<T, Body extends object>(
  schema: ResponseSchema<T>,
  path: ApiPath,
  version: number,
) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (body: Body): Promise<T> =>
      apiFetch(schema, path, { method: 'PUT', body, version }),
    onSettled: () => refreshWorkspace(queryClient, path),
    gcTime: 0,
    retry: retryWrite,
  });
}
