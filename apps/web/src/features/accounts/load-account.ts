import type { AccountResponse, AccountsResponse } from '@portolens/contracts';
import { type QueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { notFound } from '@tanstack/react-router';

import { accountsQuery } from './accounts-query';

const findIn = ({ items }: AccountsResponse, accountId: string) =>
  items.find(({ id }) => id === accountId);

/** Loads the list that holds the account: the API has no route for a single one (ADR 0041). */
export async function loadAccount(
  queryClient: QueryClient,
  workspaceId: string,
  accountId: string,
): Promise<void> {
  const query = accountsQuery(workspaceId);
  if (findIn(await queryClient.ensureQueryData(query), accountId)) {
    return;
  }
  // The list in the cache may be older than the account.
  if (!findIn(await queryClient.fetchQuery({ ...query, staleTime: 0 }), accountId)) {
    notFound({ throw: true });
  }
}

/** The account that `loadAccount` has found: accounts are never deleted. */
export function useAccount(workspaceId: string, accountId: string): AccountResponse {
  const { data } = useSuspenseQuery(accountsQuery(workspaceId));
  const account = findIn(data, accountId);
  if (account === undefined) {
    throw new Error('The account is no longer in the list.');
  }
  return account;
}
