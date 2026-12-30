import type {
  AccountResponse,
  AccountsResponse,
  CategoriesResponse,
  CategoryResponse,
  OperationsResponse,
} from '@portolens/contracts';

import { WORKSPACE } from './session';

const PATH = `/api/v1/workspaces/${WORKSPACE.id}` as const;

export const READ_WORKSPACE = `GET ${PATH}` as const;
export const READ_ACCOUNTS = `GET ${PATH}/accounts` as const;
export const READ_CATEGORIES = `GET ${PATH}/categories` as const;
export const READ_OPERATIONS = `GET ${PATH}/operations` as const;
/** Those of one account, as its page reads them. */
export const readOperationsOf = ({ id }: AccountResponse) =>
  `${READ_OPERATIONS}?accountId=${id}` as const;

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

type Operation = OperationsResponse['items'][number];
type Transaction = Extract<Operation, { type: 'TRANSACTION' }>;

/** Without `lines`, all of the amount is in the category of `category()`. */
export const transaction = ({
  amount = { amount: '-45.90', currency: 'EUR' },
  ...changes
}: Partial<Transaction> = {}): Transaction => ({
  id: '01a28e7a-fabf-772f-92bb-ad9e43230501',
  type: 'TRANSACTION',
  accountId: account().id,
  date: '2026-12-28',
  amount,
  label: 'Market',
  note: null,
  isFixed: false,
  lines: [
    { id: '01a28e7a-fabf-772f-92bb-ad9e43230601', categoryId: category().id, amount, note: null },
  ],
  voidedAt: null,
  version: 1,
  balanceAfter: null,
  ...changes,
});

/** The opening of `account()`. */
export const opening = (
  changes: Partial<Extract<Operation, { type: 'OPENING' }>> = {},
): Operation => ({
  id: '01a28e7a-fabf-772f-92bb-ad9e43230502',
  type: 'OPENING',
  accountId: account().id,
  date: account().opening.date,
  amount: account().opening.balance,
  balanceAfter: null,
  ...changes,
});

export const operationsAnswer = (items: Operation[], nextCursor: string | null = null) =>
  Response.json({ items, nextCursor } satisfies OperationsResponse);

export const accountsAnswer = (...items: AccountResponse[]) =>
  Response.json({ items } satisfies AccountsResponse);

export const categoriesAnswer = (...items: CategoryResponse[]) =>
  Response.json({ items } satisfies CategoriesResponse);

/** What the API answers to the pages of a workspace, for `mockApi`. */
export const ledger = {
  [READ_WORKSPACE]: () => Response.json(WORKSPACE),
  [READ_ACCOUNTS]: () => accountsAnswer(account()),
  [READ_CATEGORIES]: () => categoriesAnswer(category()),
  [READ_OPERATIONS]: () => operationsAnswer([transaction(), opening()]),
  [readOperationsOf(account())]: () =>
    operationsAnswer([
      transaction({ balanceAfter: { amount: '954.10', currency: 'EUR' } }),
      opening({ balanceAfter: account().opening.balance }),
    ]),
};
