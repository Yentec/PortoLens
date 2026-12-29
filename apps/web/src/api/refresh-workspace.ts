import type { QueryClient } from '@tanstack/react-query';

import type { ApiPath } from './api-fetch';

/** First part of the key of everything that is read in a workspace. */
export const WORKSPACES = 'workspaces';

/**
 * Reads again what is on the screen after a write in a workspace, before the write counts as done: one
 * operation changes several lists and balances. A refusal too: a 412 means that something has changed, and
 * after a lost answer nobody knows.
 */
export async function refreshWorkspace(queryClient: QueryClient, path: ApiPath): Promise<void> {
  if (path.startsWith('/api/v1/workspaces/')) {
    await queryClient.invalidateQueries({ queryKey: [WORKSPACES] });
  }
}
