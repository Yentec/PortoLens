import type { AccountResponse } from '@portolens/contracts';
import { useSuspenseQuery } from '@tanstack/react-query';
import { useMemo } from 'react';

import { accountsQuery } from '../accounts/accounts-query';
import { categoriesQuery } from '../categories/categories-query';

/** Neither archived (`A5`) nor an investment account, which has transfers only (ADR 0007). */
export const acceptsOperations = ({ archivedAt, kind }: AccountResponse) =>
  archivedAt === null && kind !== 'INVESTMENT';

/** What the forms of the operations offer. The page has loaded the accounts and the categories. */
export function useOperationChoices(workspaceId: string) {
  const { data: accounts } = useSuspenseQuery(accountsQuery(workspaceId));
  const { data: categories } = useSuspenseQuery(categoriesQuery(workspaceId));

  return useMemo(
    () => ({
      accounts: accounts.items.filter(acceptsOperations),
      categories: categories.items,
      names: new Map([...accounts.items, ...categories.items].map(({ id, name }) => [id, name])),
    }),
    [accounts, categories],
  );
}
