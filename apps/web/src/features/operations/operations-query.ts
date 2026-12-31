import { operationsResponseSchema } from '@portolens/contracts';
import { infiniteQueryOptions } from '@tanstack/react-query';

import { apiFetch } from '../../api/api-fetch';
import { WORKSPACES } from '../../api/refresh-workspace';
import type { OperationFilters } from './operation-filters';

export interface OperationSearch extends OperationFilters {
  /** Words of the label or of the note. */
  readonly search?: string | undefined;
}

/**
 * The operations of a workspace, page by page (ADR 0046). After a write, every page that was read is read again, one
 * after the other: each one gives the place of the next.
 */
export const operationsQuery = (workspaceId: string, search: OperationSearch) =>
  infiniteQueryOptions({
    queryKey: [WORKSPACES, workspaceId, 'operations', search],
    queryFn: ({ pageParam, signal }) =>
      apiFetch(
        operationsResponseSchema,
        `/api/v1/workspaces/${workspaceId}/operations${queryOf({ ...search, cursor: pageParam })}`,
        { signal },
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: ({ nextCursor }) => nextCursor ?? undefined,
  });

function queryOf(values: Record<string, string | true | undefined>): string {
  const query = new URLSearchParams();
  for (const [name, value] of Object.entries(values)) {
    if (value !== undefined) {
      query.set(name, String(value));
    }
  }
  // The same address for the same filters, whatever the order in which they were chosen.
  query.sort();
  return query.size === 0 ? '' : `?${query.toString()}`;
}
