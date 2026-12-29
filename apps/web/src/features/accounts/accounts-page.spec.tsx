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

/** The text of each row of a table, below its header. */
const rowsOf = (table: string) =>
  within(screen.getByRole('table', { name: table, hidden: true }))
    .getAllByRole('row', { hidden: true })
    .slice(1)
    .map((row) => [...row.children].map(({ textContent }) => textContent));

describe('accounts page (ADR 0043)', () => {
  it('shows each account with its balance, in the order of the API', async () => {
    await openAccounts(
      account({ id: '01a28e7a-fabf-772f-92bb-ad9e43230301', name: 'Épargne', kind: 'SAVINGS' }),
      account({
        id: '01a28e7a-fabf-772f-92bb-ad9e43230302',
        name: 'Everyday',
        balance: { amount: '-93.84', currency: 'EUR' },
      }),
    );

    expect(rowsOf('Accounts')).toEqual([
      ['ÉpargneSavings account', '€1,250.40'],
      ['EverydayChecking account', '-€93.84'],
    ]);
    expect(screen.queryByRole('group')).toBeNull();
  });

  it('writes the amounts in the language of the interface', async () => {
    await openAccounts(account());

    await i18next.changeLanguage('fr');

    await heading('Comptes');
    expect(rowsOf('Comptes')).toEqual([['EverydayCompte courant', '1\u202f250,40\u00a0€']]);
  });

  it('says that the balance of an investment is not its value (ADR 0007)', async () => {
    await openAccounts(account({ name: 'Broker', kind: 'INVESTMENT' }));

    expect(rowsOf('Accounts')).toEqual([
      ['BrokerInvestment account – what was paid in, not its market value', '€1,250.40'],
    ]);
  });

  it('folds the archived accounts, with their number', async () => {
    await openAccounts(
      account(),
      account({
        id: '01a28e7a-fabf-772f-92bb-ad9e43230302',
        name: 'Closed',
        archivedAt: ARCHIVED_AT,
      }),
    );

    expect(rowsOf('Accounts')).toEqual([['EverydayChecking account', '€1,250.40']]);
    expect(rowsOf('Archived accounts (1)')).toEqual([['ClosedChecking account', '€1,250.40']]);
    expect(screen.getByRole<HTMLDetailsElement>('group').open).toBe(false);
  });

  it('says that there is no account, even when some are archived', async () => {
    await openAccounts(account({ archivedAt: ARCHIVED_AT }));

    expect(screen.getByText(/^No account yet\. Add the first one/)).toBeDefined();
    expect(rowsOf('Archived accounts (1)')).toHaveLength(1);
  });
});
