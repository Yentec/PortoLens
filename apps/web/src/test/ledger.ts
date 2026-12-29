import type {
  AccountResponse,
  AccountsResponse,
  CategoriesResponse,
  CategoryResponse,
} from '@portolens/contracts';

import { WORKSPACE } from './session';

const PATH = `/api/v1/workspaces/${WORKSPACE.id}` as const;

export const READ_WORKSPACE = `GET ${PATH}` as const;
export const READ_ACCOUNTS = `GET ${PATH}/accounts` as const;
export const READ_CATEGORIES = `GET ${PATH}/categories` as const;

/** Invented, like every amount of the tests. */
export const account = (changes: Partial<AccountResponse> = {}): AccountResponse => ({
  id: '01a28e7a-fabf-772f-92bb-ad9e43230301',
  name: 'Everyday',
  kind: 'CHECKING',
  opening: { date: '2026-12-01', balance: { amount: '1000.00', currency: 'EUR' } },
  balance: { amount: '1250.40', currency: 'EUR' },
  archivedAt: null,
  version: 1,
  ...changes,
});

export const category = (changes: Partial<CategoryResponse> = {}): CategoryResponse => ({
  id: '01a28e7a-fabf-772f-92bb-ad9e43230401',
  name: 'Groceries',
  kind: 'EXPENSE',
  archivedAt: null,
  version: 1,
  ...changes,
});

export const accountsAnswer = (...items: AccountResponse[]) =>
  Response.json({ items } satisfies AccountsResponse);

export const categoriesAnswer = (...items: CategoryResponse[]) =>
  Response.json({ items } satisfies CategoriesResponse);

/** What the API answers to the pages of a workspace, for `mockApi`. */
export const ledger = {
  [READ_WORKSPACE]: () => Response.json(WORKSPACE),
  [READ_ACCOUNTS]: () => accountsAnswer(account()),
  [READ_CATEGORIES]: () => categoriesAnswer(category()),
};
