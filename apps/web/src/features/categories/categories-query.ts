import { categoriesResponseSchema } from '@portolens/contracts';
import { queryOptions } from '@tanstack/react-query';

import { apiFetch } from '../../api/api-fetch';

/** The categories of a workspace, archived ones included (ADR 0040). */
export const categoriesQuery = (workspaceId: string) =>
  queryOptions({
    queryKey: ['workspaces', workspaceId, 'categories'],
    queryFn: ({ signal }) =>
      apiFetch(categoriesResponseSchema, `/api/v1/workspaces/${workspaceId}/categories`, {
        signal,
      }),
  });
