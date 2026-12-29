import type { AccountResponse } from '@portolens/contracts';
import { screen, waitFor } from '@testing-library/react';
import i18next from 'i18next';
import { describe, expect, it } from 'vitest';

import { accessibilityProblems } from '../../test/accessibility';
import { account, accountsAnswer, ledger, READ_ACCOUNTS } from '../../test/ledger';
import { mockApi } from '../../test/mock-api';
import { problemResponse } from '../../test/problem-response';
import { renderApp } from '../../test/render-app';
import { alertText, chooseAction, field, heading, press, type } from '../../test/screen';
import { signedInWithWorkspace, WORKSPACE } from '../../test/session';

const EVERYDAY = account({ version: 3 });
const PATH = `/api/v1/workspaces/${WORKSPACE.id}/accounts/${EVERYDAY.id}` as const;
const RENAME = `PUT ${PATH}` as const;
const CORRECT = `PUT ${PATH}/opening` as const;
const ARCHIVE = `POST ${PATH}/archive` as const;
const UNARCHIVE = `POST ${PATH}/unarchive` as const;
const ARCHIVED = { ...EVERYDAY, archivedAt: '2026-12-29T10:00:00.000Z', version: 4 };
const EMPTY = { ...EVERYDAY, balance: { amount: '0.00', currency: 'EUR' } } as const;
const PAGE = `/workspaces/${WORKSPACE.id}/accounts/${EVERYDAY.id}`;

/** Opens the page. `store` changes what the API has from then on. */
async function openPage(item: AccountResponse) {
  let stored = item;
  const api = mockApi({
    'GET /api/v1/me': signedInWithWorkspace,
    ...ledger,
    [READ_ACCOUNTS]: () => accountsAnswer(stored),
  });
  const { queryClient } = renderApp(PAGE);
  await heading(item.name);
  return {
    ...api,
    store: (newItem: AccountResponse) => {
      stored = newItem;
    },
    /** What coming back to the tab does. */
    readAgain: () => {
      void queryClient.invalidateQueries();
    },
  };
}

const dialog = () => screen.queryByRole('dialog');
/** What the menu offers. */
async function actions() {
  press('Actions');
  const names = screen.getAllByRole('menuitem').map(({ textContent }) => textContent);
  press('Actions');
  await waitFor(() => {
    expect(screen.queryByRole('menu')).toBeNull();
  });
  return names;
}
const outcome = (text: string) =>
  waitFor(() => {
    const status = screen.getByRole('status');
    expect(status.textContent).toBe(text);
    return status;
  });
/** The value that a list of the page gives for a name. */
const valueOf = (name: string) => screen.getByText(name).nextElementSibling?.textContent;

describe('account page (ADR 0043)', () => {
  it('shows the balance, and the opening', async () => {
    await openPage(EVERYDAY);

    expect(screen.getByText('Checking account')).toBeDefined();
    expect(valueOf('Balance today')).toBe('€1,250.40');
    expect(valueOf('Opening balance, on December 1, 2026')).toBe('€1,000.00');

    expect(screen.queryByText('what was paid in, not the market value')).toBeNull();

    await i18next.changeLanguage('fr');
    await screen.findByText('Compte courant');
    expect(valueOf('Solde de départ, le 1 décembre 2026')).toBe('1\u202f000,00\u00a0€');
  });

  it('says that the balance of an investment is not its value (ADR 0007)', async () => {
    await openPage(account({ kind: 'INVESTMENT' }));

    expect(screen.getByText('Investment account')).toBeDefined();
    expect(screen.getByText('what was paid in, not the market value')).toBeDefined();
  });

  it('opens from the list', async () => {
    mockApi({ 'GET /api/v1/me': signedInWithWorkspace, ...ledger });
    const { currentPath } = renderApp(`/workspaces/${WORKSPACE.id}/accounts`);

    (await screen.findByRole('link', { name: /^Everyday/ })).click();

    await heading('Everyday');
    expect(currentPath()).toBe(PAGE);
  });

  it('opens an account that is newer than the list in the cache', async () => {
    const { answers } = mockApi({
      'GET /api/v1/me': signedInWithWorkspace,
      ...ledger,
      [READ_ACCOUNTS]: () => accountsAnswer(),
    });
    const { router } = renderApp(`/workspaces/${WORKSPACE.id}/accounts`);
    await heading('Accounts');
    answers[READ_ACCOUNTS] = () => accountsAnswer(EVERYDAY);

    router.history.push(PAGE);

    await heading('Everyday');
  });

  it('is not found when the workspace has no such account', async () => {
    mockApi({
      'GET /api/v1/me': signedInWithWorkspace,
      ...ledger,
      [READ_ACCOUNTS]: () => accountsAnswer(),
    });

    renderApp(PAGE);

    await heading('Page not found');
  });

  it('renames it, with the version that is on the screen', async () => {
    const { answers, sentTo, store, versionsSentTo } = await openPage(EVERYDAY);
    answers[RENAME] = () => {
      const joint = { ...EVERYDAY, name: 'Joint', version: 4 };
      store(joint);
      return Response.json(joint);
    };
    chooseAction('Actions', 'Rename');
    expect(field('Name').value).toBe('Everyday');
    type('Name', 'Joint');

    press('Save');

    await outcome('“Joint” has been saved.');
    await heading('Joint');
    expect(sentTo(RENAME)).toEqual([{ name: 'Joint' }]);
    expect(versionsSentTo(RENAME)).toEqual(['"3"']);
    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Actions' }));
    });
  });

  it('shows the current name after a conflict', async () => {
    const { answers, store } = await openPage(EVERYDAY);
    answers[RENAME] = () => {
      store({ ...EVERYDAY, name: 'Joint', version: 4 });
      return problemResponse(412, 'CONCURRENT_MODIFICATION');
    };
    chooseAction('Actions', 'Rename');
    type('Name', 'Daily');

    press('Save');

    await alertText();
    expect(screen.getByText('It is now: Joint. Save again to replace it.')).toBeDefined();
    expect(field('Name').value).toBe('Daily');
  });

  it('corrects the opening, from what it is', async () => {
    const { answers, sentTo, store, versionsSentTo } = await openPage(EVERYDAY);
    answers[CORRECT] = () => {
      const corrected = account({
        opening: { date: '2026-11-30', balance: { amount: '-20.50', currency: 'EUR' } },
        balance: { amount: '229.90', currency: 'EUR' },
        version: 4,
      });
      store(corrected);
      return Response.json(corrected);
    };
    chooseAction('Actions', 'Correct the opening balance');
    expect(await accessibilityProblems()).toEqual([]);
    expect(field('Tracked from').textContent).toBe('December 1, 2026');
    expect(field('Balance on that day, in euros').value).toBe('1000.00');
    press('Tracked from December 1, 2026');
    press('Previous month');
    press('Monday, November 30, 2026');
    type('Balance on that day, in euros', '-20,5');

    press('Save');

    await outcome('The opening balance of “Everyday” has been saved.');
    expect(sentTo(CORRECT)).toEqual([{ date: '2026-11-30', balance: '-20.5' }]);
    expect(versionsSentTo(CORRECT)).toEqual(['"3"']);
    expect(valueOf('Opening balance, on November 30, 2026')).toBe('-€20.50');
    expect(valueOf('Balance today')).toBe('€229.90');
  });

  it('says why an opening is refused, or what it is now', async () => {
    const { answers, store } = await openPage(EVERYDAY);
    answers[CORRECT] = () => problemResponse(422, 'OPENING_AFTER_FIRST_ENTRY');
    chooseAction('Actions', 'Correct the opening balance');

    press('Save');

    expect(await alertText()).toBe(
      'This account has an older operation. Choose the date of this operation, or an earlier one.',
    );

    answers[CORRECT] = () => {
      store({
        ...EVERYDAY,
        opening: { ...EVERYDAY.opening, balance: { amount: '5.00', currency: 'EUR' } },
        version: 4,
      });
      return problemResponse(412, 'CONCURRENT_MODIFICATION');
    };
    press('Save');

    expect(
      await screen.findByText('It is now: €5.00 on December 1, 2026. Save again to replace it.'),
    ).toBeDefined();
  });

  it('archives an empty account at once, then restores it', async () => {
    const { answers, sentTo, store, versionsSentTo } = await openPage(EMPTY);
    answers[ARCHIVE] = () => {
      store({ ...ARCHIVED, balance: EMPTY.balance });
      return Response.json(ARCHIVED);
    };
    chooseAction('Actions', 'Archive');

    expect(dialog()).toBeNull();
    const message = await outcome('“Everyday” is archived.');
    expect(document.activeElement).toBe(message);
    expect(sentTo(ARCHIVE)).toEqual([{}]);
    expect(versionsSentTo(ARCHIVE)).toEqual(['"3"']);
    expect(
      screen.getByText('This account is archived: its balance can no longer change.'),
    ).toBeDefined();
    // A5: the API would refuse to correct its opening.
    expect(await actions()).toEqual(['Rename', 'Restore']);

    answers[UNARCHIVE] = () => {
      const restored = { ...EMPTY, version: 5 };
      store(restored);
      return Response.json(restored);
    };
    chooseAction('Actions', 'Restore');

    await outcome('“Everyday” can be used again.');
    expect(versionsSentTo(UNARCHIVE)).toEqual(['"4"']);
    expect(await actions()).toEqual(['Rename', 'Correct the opening balance', 'Archive']);
  });

  it('restores an account that has money without asking', async () => {
    const { answers, store } = await openPage(ARCHIVED);
    answers[UNARCHIVE] = () => {
      store(EVERYDAY);
      return Response.json(EVERYDAY);
    };

    chooseAction('Actions', 'Restore');

    expect(dialog()).toBeNull();
    await outcome('“Everyday” can be used again.');
  });

  it('asks before archiving an account that still has money', async () => {
    const { answers, sentTo, store } = await openPage(EVERYDAY);
    chooseAction('Actions', 'Archive');
    expect(screen.getByRole('dialog', { name: 'Archive the account' }).textContent).toContain(
      'Its balance is still €1,250.40.',
    );
    expect(await accessibilityProblems()).toEqual([]);

    press('Cancel');

    expect(dialog()).toBeNull();
    expect(sentTo(ARCHIVE)).toEqual([]);

    chooseAction('Actions', 'Archive');
    answers[ARCHIVE] = () => problemResponse(412, 'CONCURRENT_MODIFICATION');
    pressInDialog('Archive');
    expect(await alertText()).toContain('has been changed in the meantime');
    expect(dialog()?.contains(screen.getByRole('alert'))).toBe(true);

    answers[ARCHIVE] = () => {
      store(ARCHIVED);
      return Response.json(ARCHIVED);
    };
    pressInDialog('Archive');

    await outcome('“Everyday” is archived.');
    expect(dialog()).toBeNull();
  });

  it('never restores an account by sending a lost archiving again', async () => {
    const { answers, readAgain, sentTo, store, versionsSentTo } = await openPage(EMPTY);
    const lost = Promise.withResolvers<Response>();
    answers[ARCHIVE] = () => lost.promise;
    chooseAction('Actions', 'Archive');
    await waitFor(() => {
      expect(sentTo(ARCHIVE)).toHaveLength(1);
    });
    // The API has archived it, and the page reads it before the connection fails.
    store(ARCHIVED);
    readAgain();
    await screen.findByText('This account is archived: its balance can no longer change.');
    answers[ARCHIVE] = () => Response.json(ARCHIVED);

    lost.reject(new TypeError('Failed to fetch'));

    await waitFor(
      () => {
        expect(screen.getByRole('status').textContent).toBe('“Everyday” is archived.');
      },
      { timeout: 3000 },
    );
    expect(versionsSentTo(ARCHIVE)).toEqual(['"3"', '"3"']);
    expect(sentTo(UNARCHIVE)).toEqual([]);
  });
});

function pressInDialog(name: string): void {
  const inside = [...(dialog()?.querySelectorAll('button') ?? [])];
  (inside.find(({ textContent }) => textContent === name) ?? expect.fail()).click();
}
