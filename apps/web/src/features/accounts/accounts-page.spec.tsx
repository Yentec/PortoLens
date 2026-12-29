import { screen, within } from '@testing-library/react';
import i18next from 'i18next';
import { describe, expect, it } from 'vitest';

import { account, accountsAnswer, ledger, READ_ACCOUNTS } from '../../test/ledger';
import { mockApi } from '../../test/mock-api';
import { renderApp } from '../../test/render-app';
import { heading } from '../../test/screen';
import { signedInWithWorkspace, WORKSPACE } from '../../test/session';

const ARCHIVED_AT = '2026-12-20T10:00:00.000Z';

async function openAccounts(...accounts: ReturnType<typeof account>[]) {
  mockApi({
    'GET /api/v1/me': signedInWithWorkspace,
    ...ledger,
    [READ_ACCOUNTS]: () => accountsAnswer(...accounts),
  });
  renderApp(`/workspaces/${WORKSPACE.id}/accounts`);
  await heading('Accounts');
}

/** The text of each line of a list. */
const linesOf = (part: HTMLElement) =>
  within(part)
    .getAllByRole('link', { hidden: true })
    .map(({ textContent }) => textContent);

/** What each card has: its title, then its lines. */
const cards = () =>
  screen.getAllByRole('heading', { level: 2 }).map((title) => {
    const card = title.closest('section') ?? expect.fail();
    return [title.textContent, ...linesOf(card)];
  });

describe('accounts page (ADR 0043)', () => {
  it('shows each account with its balance, by kind, then in the order of the API', async () => {
    await openAccounts(
      account({ id: '01a28e7a-fabf-772f-92bb-ad9e43230301', name: 'Épargne', kind: 'SAVINGS' }),
      account({
        id: '01a28e7a-fabf-772f-92bb-ad9e43230302',
        name: 'Everyday',
        balance: { amount: '-93.84', currency: 'EUR' },
      }),
      account({ id: '01a28e7a-fabf-772f-92bb-ad9e43230303', name: 'Joint' }),
    );

    expect(cards()).toEqual([
      [
        'Checking accounts',
        'Everyday Tracked since December 1, 2026 -€93.84',
        'Joint Tracked since December 1, 2026 €1,250.40',
      ],
      ['Savings', 'Épargne Tracked since December 1, 2026 €1,250.40'],
    ]);
    expect(screen.queryByRole('group')).toBeNull();
  });

  it('writes the amounts in the language of the interface', async () => {
    await openAccounts(account());

    await i18next.changeLanguage('fr');

    await heading('Comptes');
    expect(cards()).toEqual([
      ['Comptes courants', 'Everyday Suivi depuis le 1 décembre 2026 1\u202f250,40\u00a0€'],
    ]);
  });

  it('says that the balance of an investment is not its value (ADR 0007)', async () => {
    await openAccounts(account({ name: 'Broker', kind: 'INVESTMENT' }));

    const title = screen.getByRole('heading', { level: 2, name: 'Investments' });
    expect(title.parentElement?.textContent).toContain('what was paid in, not the market value');
  });

  it('folds the archived accounts, with their number', async () => {
    await openAccounts(
      account(),
      account({
        id: '01a28e7a-fabf-772f-92bb-ad9e43230302',
        name: 'Closed',
        kind: 'INVESTMENT',
        archivedAt: ARCHIVED_AT,
      }),
    );

    expect(cards()).toEqual([
      ['Checking accounts', 'Everyday Tracked since December 1, 2026 €1,250.40'],
    ]);
    const archived = screen.getByRole<HTMLDetailsElement>('group');
    expect(archived.open).toBe(false);
    expect(screen.getByText('Archived accounts (1)')).toBeDefined();
    // Nothing above the line says its kind.
    expect(linesOf(archived)).toEqual([
      'Closed Investment account – what was paid in, not the market value €1,250.40',
    ]);
  });

  it('says that there is no account, even when some are archived', async () => {
    await openAccounts(account({ archivedAt: ARCHIVED_AT }));

    expect(screen.getByText(/^No account yet\. Add the first one/)).toBeDefined();
    expect(screen.queryByRole('heading', { level: 2 })).toBeNull();
    expect(linesOf(screen.getByRole('group'))).toHaveLength(1);
  });
});
