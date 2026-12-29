import { idSchema, type WorkspaceResponse, workspaceResponseSchema } from '@portolens/contracts';
import { type QueryClient, queryOptions } from '@tanstack/react-query';
import { notFound } from '@tanstack/react-router';

import { ApiError } from '../../api/api-errors';
import { apiFetch } from '../../api/api-fetch';
import { WORKSPACES } from '../../api/refresh-workspace';

const workspaceQuery = (workspaceId: string) =>
  queryOptions({
    queryKey: [WORKSPACES, workspaceId],
    queryFn: ({ signal }) =>
      apiFetch(workspaceResponseSchema, `/api/v1/workspaces/${workspaceId}`, { signal }),
  });

/**
 * The workspace named by the address of the page. One that does not exist and one of someone else are
 * the same "page not found": the API does not tell them apart either (ADR 0009).
 */
export async function loadWorkspace(
  queryClient: QueryClient,
  workspaceId: string,
): Promise<WorkspaceResponse> {
  // Anything may be written there: "../me" would call another route of the API.
  if (!idSchema.safeParse(workspaceId).success) {
    notFound({ throw: true });
  }
  try {
    return await queryClient.ensureQueryData({
      ...workspaceQuery(workspaceId),
      revalidateIfStale: true,
    });
  } catch (error) {
    if (error instanceof ApiError && error.code === 'NOT_FOUND') {
      notFound({ throw: true });
    }
    throw error;
  }
}
