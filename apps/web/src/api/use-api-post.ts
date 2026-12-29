import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRef } from 'react';

import { type ApiPath, apiFetch, type ResponseSchema } from './api-fetch';
import { refreshWorkspace } from './refresh-workspace';
import { retryWrite } from './retry-write';

/** What the user wants to do, from the first attempt until the API has accepted it. */
interface Intent<T> {
  readonly request: string;
  readonly idempotencyKey: string;
  /** The answer being waited for: a double click shares it. */
  answer?: Promise<T>;
}

/**
 * Creates something with a POST, or commands an entity whose `version` the user sees (ADR 0038), at most
 * once per intent of the user (ADR 0027). The idempotency key follows the content: the same content keeps
 * its key until the API accepts it, so an answer lost on the way never creates a duplicate, whether the
 * retry is automatic or a new click. Another content, or the same one after a success, is a new intent.
 *
 * The key belongs to the component: it is lost when the component is unmounted.
 */
export function useApiPost<T, Body extends object>(
  schema: ResponseSchema<T>,
  path: ApiPath,
  version?: number,
) {
  const queryClient = useQueryClient();
  const currentIntent = useRef<Intent<T>>(undefined);

  return useMutation({
    mutationFn: async (body: Body): Promise<T> => {
      const request = JSON.stringify([path, version, body]);
      // TanStack Query calls this function again for each attempt: never create a key without
      // looking for the one of the intent first.
      if (currentIntent.current?.request !== request) {
        currentIntent.current = { request, idempotencyKey: crypto.randomUUID() };
      }
      const intent = currentIntent.current;
      intent.answer ??= apiFetch(schema, path, {
        method: 'POST',
        body,
        idempotencyKey: intent.idempotencyKey,
        version,
      }).finally(() => {
        delete intent.answer;
      });
      const answer = await intent.answer;

      if (currentIntent.current === intent) {
        currentIntent.current = undefined;
      }
      return answer;
    },
    onSettled: () => refreshWorkspace(queryClient, path),
    // What was sent, a password sometimes, is forgotten with the component.
    gcTime: 0,
    retry: retryWrite,
  });
}
