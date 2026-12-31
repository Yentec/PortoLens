import type { AccountResponse } from '@portolens/contracts';
import { screen } from '@testing-library/react';
import i18next from 'i18next';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { accessibilityProblems } from '../../test/accessibility';
import { account, accountsAnswer, ledger, READ_ACCOUNTS } from '../../test/ledger';
import { mockApi } from '../../test/mock-api';
import { problemResponse } from '../../test/problem-response';
import { renderApp } from '../../test/render-app';
import {
  alertText,
  choose,
  descriptionOf,
  field,
  heading,
  outcome,
  press,
  type,
} from '../../test/screen';
import { signedInWithWorkspace, WORKSPACE } from '../../test/session';

const CREATE = `POST /api/v1/workspaces/${WORKSPACE.id}/accounts` as const;

async function openDialog() {
  let stored: AccountResponse[] = [];
  const api = mockApi({
    'GET /api/v1/me': signedInWithWorkspace,
    ...ledger,
    [READ_ACCOUNTS]: () => accountsAnswer(...stored),
    [CREATE]: () => {
      stored = [account({ name: 'Savings' })];
      return Response.json(stored[0], { status: 201 });
    },
  });
  renderApp(`/workspaces/${WORKSPACE.id}/accounts`);
  await heading('Accounts');
  screen.getByRole('button', { name: 'Add an account' }).focus();
  press('Add an account');
  return api;
}

describe('new account (ADR 0043)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('sends its opening, with the amount as the API expects it', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-15T12:00:00Z') });
    const { sentTo } = await openDialog();
    expect(screen.getByRole('dialog', { name: 'Add an account' })).toBeDefined();
    expect(await accessibilityProblems()).toEqual([]);
    type('Name', 'Savings');
    choose('Kind', 'Savings account');
    type('Tracked from', '12/1');
    type('Balance on that day, in euros', '1 234,56 €');

    press('Save');

    await outcome('“Savings” has been added.');
    expect(sentTo(CREATE)).toEqual([
      { name: 'Savings', kind: 'SAVINGS', opening: { date: '2026-12-01', balance: '1234.56' } },
    ]);
    expect(screen.getByRole('link', { name: /^Savings/ })).toBeDefined();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Add an account' }));
  });

  it('starts today, in the time zone of the workspace (ADR 0005)', async () => {
    // Already the 30th in Paris.
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-29T23:30:00Z') });

    await openDialog();

    expect(field('Tracked from').value).toBe('12/30/2026');
    press('Choose a date');
    const isDisabled = (name: string) =>
      screen.getByRole<HTMLButtonElement>('button', { name }).disabled;
    expect(isDisabled('Wednesday, December 30, 2026')).toBe(false);
    expect(isDisabled('Thursday, December 31, 2026')).toBe(true);
  });

  it.each([
    ['an amount that could be two', '1,234'],
    ['no amount', ''],
  ])('asks again for %s, without calling the API', async (_label, balance) => {
    const { sentTo } = await openDialog();
    type('Name', 'Savings');
    type('Balance on that day, in euros', balance);
    screen.getByRole('button', { name: 'Save' }).focus();

    press('Save');

    expect(await alertText()).toBe('Some of the information entered is not valid.');
    const refused = field('Balance on that day, in euros');
    expect(refused.getAttribute('aria-invalid')).toBe('true');
    expect(refused.value).toBe(balance);
    expect(document.activeElement).toBe(refused);
    expect(descriptionOf('Balance on that day, in euros')).toContain('such as 1234.56');
    expect(field('Tracked from').getAttribute('aria-invalid')).toBe('false');
    expect(sentTo(CREATE)).toEqual([]);
  });

  it.each(['12/31/2026', '28/12', ''])(
    'asks again for a day that has not come or cannot be read (%s)',
    async (day) => {
      vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-30T12:00:00Z') });
      const { sentTo } = await openDialog();
      type('Name', 'Savings');
      type('Balance on that day, in euros', '0');
      type('Tracked from', day);

      press('Save');

      await alertText();
      expect(document.activeElement).toBe(field('Tracked from'));
      expect(field('Tracked from').value).toBe(day);
      expect(descriptionOf('Tracked from')).toBe('A date like 12/28/2026, today at the latest.');
      expect(sentTo(CREATE)).toEqual([]);
    },
  );

  it('points at a field that only the API refuses', async () => {
    const { answers } = await openDialog();
    answers[CREATE] = () =>
      problemResponse(400, 'VALIDATION_FAILED', {
        errors: [{ path: ['opening', 'date'], code: 'custom' }],
      });
    type('Name', 'Savings');
    type('Balance on that day, in euros', '0');

    press('Save');

    await alertText();
    expect(field('Tracked from').getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe(field('Tracked from'));
    expect(descriptionOf('Tracked from')).toBe('A date like 12/28/2026, today at the latest.');
    expect(await accessibilityProblems()).toEqual([]);
  });

  it('keeps what was typed when the name is taken', async () => {
    const { answers } = await openDialog();
    answers[CREATE] = () => problemResponse(409, 'ACCOUNT_NAME_TAKEN');
    type('Name', 'Savings');
    type('Balance on that day, in euros', '-150,2');

    press('Save');

    expect(await alertText()).toBe('Another account already has this name.');
    expect(field('Balance on that day, in euros').value).toBe('-150,2');
  });

  it('is in French too', async () => {
    await openDialog();

    await i18next.changeLanguage('fr');

    expect(await screen.findByRole('dialog', { name: 'Ajouter un compte' })).toBeDefined();
    expect(field('Solde ce jour-là, en euros')).toBeDefined();
  });
});
