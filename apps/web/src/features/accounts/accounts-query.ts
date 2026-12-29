import { accountsResponseSchema } from '@portolens/contracts';
import { queryOptions } from '@tanstack/react-query';

import { apiFetch } from '../../api/api-fetch';
import { WORKSPACES } from '../../api/refresh-workspace';

/** The accounts of a workspace, archived ones included, with their balance of today (ADR 0041). */
export const accountsQuery = (workspaceId: string) =>
  queryOptions({
    queryKey: [WORKSPACES, workspaceId, 'accounts'],
    queryFn: ({ signal }) =>
      apiFetch(accountsResponseSchema, `/api/v1/workspaces/${workspaceId}/accounts`, { signal }),
  });
