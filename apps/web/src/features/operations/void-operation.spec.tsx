import { screen, waitFor, within } from '@testing-library/react';
import i18next from 'i18next';
import { describe, expect, it } from 'vitest';

import { accessibilityProblems } from '../../test/accessibility';
import { ledger, operationsAnswer, READ_OPERATIONS, transaction } from '../../test/ledger';
import { mockApi } from '../../test/mock-api';
import { problemResponse } from '../../test/problem-response';
import { renderApp } from '../../test/render-app';
import { alertText, chooseAction, heading, outcome, press, typeKey } from '../../test/screen';
import { signedInWithWorkspace, WORKSPACE } from '../../test/session';

type Transaction = ReturnType<typeof transaction>;

const MARKET = transaction({ version: 3 });
const BAKERY = transaction({ id: '01a28e7a-fabf-772f-92bb-ad9e43230509', label: 'Bakery' });
const VOIDED = { ...MARKET, voidedAt: '2026-12-29T10:00:00.000Z', version: 4 };
const VOID = `POST /api/v1/workspaces/${WORKSPACE.id}/operations/${MARKET.id}/void` as const;

/** Opens the page. `store` changes the first operation from then on. */
async function openPage() {
  let stored: Transaction = MARKET;
  const store = (changed: Transaction) => {
    stored = changed;
  };
  const api = mockApi({
    'GET /api/v1/me': signedInWithWorkspace,
    ...ledger,
    [READ_OPERATIONS]: () => operationsAnswer([stored, BAKERY]),
    [`${READ_OPERATIONS}/${MARKET.id}`]: () => Response.json(stored),
    [`${READ_OPERATIONS}/${BAKERY.id}`]: () => Response.json(BAKERY),
    [VOID]: () => {
      store(VOIDED);
      return Response.json(VOIDED);
    },
  });
  renderApp(`/workspaces/${WORKSPACE.id}/operations`);
  await heading('Operations');
  return { ...api, store };
}

const ask = () => {
  chooseAction('Actions for Market', 'Void the operation');
};
const question = () => screen.queryByRole('alertdialog', { name: 'Void this operation?' });

describe('voiding of an operation (ADR 0048)', () => {
  it('asks first, then says that it is done', async () => {
    const { sentTo, versionsSentTo } = await openPage();
    ask();
    expect(question()?.textContent).toContain(
      '“Market”, -€45.90, will no longer count in the balance. It stays in the history. This is final.',
    );
    expect(await accessibilityProblems()).toEqual([]);

    press('Void the operation');

    await outcome('“Market” is voided.');
    expect(sentTo(VOID)).toEqual([{}]);
    expect(versionsSentTo(VOID)).toEqual(['"3"']);
    expect(question()).toBeNull();
    const [line] = screen.getAllByRole('listitem');
    expect(within(line ?? expect.fail()).getByText('Voided')).toBeDefined();
    expect(within(line ?? expect.fail()).queryAllByRole('button')).toEqual([]);
    // The menu that was used has gone.
    expect(document.activeElement).toBe(await heading('Operations'));
  });

  it.each([
    [
      'the button',
      () => {
        press('Keep it');
      },
    ],
    ['Escape', () => typeKey('Escape')],
  ])('changes nothing when the question is left with %s', async (_label, leave) => {
    const { sentTo } = await openPage();
    ask();

    leave();

    await waitFor(() => {
      expect(question()).toBeNull();
    });
    expect(sentTo(VOID)).toEqual([]);
  });

  it('says why it could not be done, and lets the user try again', async () => {
    const { answers } = await openPage();
    const accept = answers[VOID];
    answers[VOID] = () => problemResponse(422, 'ACCOUNT_ARCHIVED');
    ask();
    press('Void the operation');
    expect(await alertText()).toBe(
      'This account is archived: its balance can no longer change. Restore it first.',
    );
    expect(question()).not.toBeNull();

    answers[VOID] = accept;
    press('Void the operation');

    await outcome('“Market” is voided.');
  });

  it('shows what the operation has become before voiding it', async () => {
    const { answers, store, versionsSentTo } = await openPage();
    const accept = answers[VOID];
    answers[VOID] = () => {
      store({ ...MARKET, label: 'Fair', version: 4 });
      return problemResponse(412, 'CONCURRENT_MODIFICATION');
    };
    ask();

    press('Void the operation');

    expect(await alertText()).toContain('has been changed in the meantime');
    expect(question()?.textContent).toContain('“Fair”, -€45.90');

    answers[VOID] = accept;
    press('Void the operation');

    await outcome('“Fair” is voided.');
    expect(versionsSentTo(VOID)).toEqual(['"3"', '"4"']);
  });

  it('is done once, and leaves alone the question that was opened before the answer', async () => {
    const { answers, sentTo, store } = await openPage();
    const answer = Promise.withResolvers<Response>();
    answers[VOID] = () => answer.promise;
    ask();
    press('Void the operation');
    await waitFor(() => {
      expect(sentTo(VOID)).toHaveLength(1);
    });
    press('Void the operation');
    press('Keep it');
    await waitFor(() => {
      expect(question()).toBeNull();
    });
    chooseAction('Actions for Bakery', 'Void the operation');

    store(VOIDED);
    answer.resolve(Response.json(VOIDED));

    await waitFor(() => {
      expect(screen.getAllByText('“Market” is voided.')).toHaveLength(1);
    });
    expect(question()?.textContent).toContain('“Bakery”');
    expect(sentTo(VOID)).toHaveLength(1);
  });

  it('is in French too', async () => {
    await openPage();
    await i18next.changeLanguage('fr');
    await heading('Opérations');

    chooseAction('Actions pour Market', 'Annuler l’opération');

    expect(screen.getByRole('alertdialog', { name: 'Annuler cette opération ?' })).toBeDefined();
    expect(screen.getByRole('button', { name: 'La garder' })).toBeDefined();
  });
});
