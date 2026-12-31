import type { AccountResponse } from '@portolens/contracts';
import { screen, within } from '@testing-library/react';
import i18next from 'i18next';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { accessibilityProblems } from '../../test/accessibility';
import {
  account,
  accountsAnswer,
  ledger,
  opening,
  operationsAnswer,
  READ_ACCOUNTS,
  READ_OPERATIONS,
  readOperationsOf,
  transaction,
} from '../../test/ledger';
import { mockApi } from '../../test/mock-api';
import { renderApp } from '../../test/render-app';
import { chooseAction, field, heading, outcome, press, type, typeKey } from '../../test/screen';
import { signedInWithWorkspace, WORKSPACE } from '../../test/session';

const PATH = `/api/v1/workspaces/${WORKSPACE.id}` as const;
const EVERYDAY = account();
const JOINT = account({ id: '01a28e7a-fabf-772f-92bb-ad9e43230302', name: 'Joint' });
const MARKET = transaction();
const CREATE = `POST ${PATH}/transactions` as const;
const VOID = `POST ${PATH}/operations/${MARKET.id}/void` as const;

const euros = (amount: string) => ({ amount, currency: 'EUR' }) as const;
const pageOf = ({ id }: AccountResponse) => `/workspaces/${WORKSPACE.id}/accounts/${id}`;

/** Opens the page of the last account. */
async function openPage(item = JOINT, answers: Parameters<typeof mockApi>[0] = {}) {
  const api = mockApi({
    'GET /api/v1/me': signedInWithWorkspace,
    ...ledger,
    [READ_ACCOUNTS]: () => accountsAnswer(EVERYDAY, item),
    [readOperationsOf(item)]: () =>
      operationsAnswer([
        transaction({ accountId: item.id, balanceAfter: euros('954.10') }),
        opening({ accountId: item.id, balanceAfter: euros('1000.00') }),
      ]),
    ...answers,
  });
  const app = renderApp(pageOf(item));
  await heading(item.name);
  return { ...api, ...app };
}

const operations = () => within(screen.getByRole('region', { name: 'Operations' }));
/** What each line has: its texts, one under the other. */
const lines = () =>
  operations()
    .queryAllByRole('listitem')
    .map((item) => [...item.querySelectorAll('p')].map(({ textContent }) => textContent));
const addButton = () => screen.queryByRole('button', { name: 'Add an operation' });

describe('operations of an account (ADR 0048)', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-30T12:00:00Z') });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows them with the balance after each one, and without the name of the account', async () => {
    const { sentTo } = await openPage();

    expect(lines()).toEqual([
      ['Market', 'Groceries', '-€45.90', 'Balance after: €954.10'],
      ['Opening balance', '', '€1,000.00', 'Balance after: €1,000.00'],
    ]);
    // Under the heading of their section.
    expect(
      operations()
        .getAllByRole('heading', { level: 3 })
        .map(({ textContent }) => textContent),
    ).toEqual(['Monday, December 28', 'Tuesday, December 1']);
    expect(sentTo(READ_OPERATIONS)).toEqual([]);
    expect(await accessibilityProblems()).toEqual([]);
  });

  it('adds an operation on this account, then shows the new balances', async () => {
    const { answers, sentTo } = await openPage();
    const bakery = transaction({
      id: '01a28e7a-fabf-772f-92bb-ad9e43230509',
      accountId: JOINT.id,
      label: 'Bakery',
      amount: euros('-4.10'),
    });
    answers[CREATE] = () => {
      answers[READ_ACCOUNTS] = () =>
        accountsAnswer(EVERYDAY, { ...JOINT, balance: euros('950.00') });
      answers[readOperationsOf(JOINT)] = () =>
        operationsAnswer([{ ...bakery, balanceAfter: euros('950.00') }]);
      return Response.json(bakery, { status: 201 });
    };

    press('Add an operation');
    expect(field('Account').textContent).toBe('Joint');
    type('Amount, in euros', '4.10');
    type('Label', 'Bakery');
    type('Category', 'groc');
    typeKey('Enter');
    press('Save');

    await outcome('“Bakery” has been added: -€4.10');
    expect(sentTo(CREATE)).toMatchObject([{ accountId: JOINT.id }]);
    expect(lines()).toEqual([['Bakery', 'Groceries', '-€4.10', 'Balance after: €950.00']]);
    expect(screen.getByText('Balance today').nextElementSibling?.textContent).toBe('€950.00');
  });

  it.each([
    ['an archived account (A5)', { archivedAt: '2026-12-20T10:00:00.000Z' }],
    ['an investment account (ADR 0007)', { kind: 'INVESTMENT' as const }],
  ])('adds nothing on %s, and still shows its operations', async (_label, changes) => {
    await openPage({ ...JOINT, ...changes });

    expect(addButton()).toBeNull();
    expect(lines()).toHaveLength(2);
  });

  it('voids one from here, and says it', async () => {
    const { answers } = await openPage(JOINT, {
      [`${READ_OPERATIONS}/${MARKET.id}`]: () => Response.json(MARKET),
    });
    answers[VOID] = () => {
      answers[readOperationsOf(JOINT)] = () => operationsAnswer([opening()]);
      return Response.json({ ...MARKET, voidedAt: '2026-12-30T10:00:00.000Z', version: 2 });
    };

    chooseAction('Actions for Market', 'Void the operation');
    press('Void the operation');

    await outcome('“Market” is voided.');
    expect(lines().map(([label]) => label)).toEqual(['Opening balance']);
  });

  it('changes one from here', async () => {
    await openPage();

    press('Change “Market”');

    expect(screen.getByRole('dialog', { name: 'Change the operation' })).toBeDefined();
    expect(field('Label').value).toBe('Market');
  });

  it('leads to the search, with the filter of this account', async () => {
    const { router } = await openPage();

    screen.getByRole('link', { name: 'Search and filter' }).click();

    await heading('Operations');
    expect(router.state.location.searchStr).toBe(`?accountId=${JOINT.id}`);
    expect(screen.getByRole('button', { name: 'Filters (1)' })).toBeDefined();
  });

  it('starts again on another account: what was open was about the former one', async () => {
    const { router } = await openPage();
    press('Change “Market”');
    expect(screen.getByRole('dialog')).toBeDefined();

    router.history.push(pageOf(EVERYDAY));

    const title = await heading('Everyday');
    expect(document.activeElement).toBe(title);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('is in French too', async () => {
    await openPage();

    await i18next.changeLanguage('fr');

    expect(await screen.findByRole('link', { name: 'Rechercher et filtrer' })).toBeDefined();
    expect(screen.getByRole('heading', { level: 2, name: 'Opérations' })).toBeDefined();
  });
});
