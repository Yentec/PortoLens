import { operationResponseSchema, type TransactionResponse } from '@portolens/contracts';
import { queryOptions, useQuery } from '@tanstack/react-query';

import { apiFetch } from '../../api/api-fetch';
import { WORKSPACES } from '../../api/refresh-workspace';

const operationQuery = (workspaceId: string, operationId: string) =>
  queryOptions({
    queryKey: [WORKSPACES, workspaceId, 'operation', operationId],
    queryFn: ({ signal }) =>
      apiFetch(
        operationResponseSchema,
        `/api/v1/workspaces/${workspaceId}/operations/${operationId}`,
        { signal },
      ),
  });

/**
 * An operation of the list, for as long as something is done with it. It is read again after a write, even refused: the
 * list may no longer have it, because of a filter or of its new date, and its version would then be lost.
 */
export function useCurrentOperation(
  workspaceId: string,
  listed: TransactionResponse,
): TransactionResponse {
  const { data } = useQuery({
    ...operationQuery(workspaceId, listed.id),
    initialData: listed,
    // The list has just been read.
    staleTime: Infinity,
    gcTime: 0,
  });
  return data.type === 'TRANSACTION' ? data : listed;
}
