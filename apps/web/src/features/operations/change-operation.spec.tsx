import type { ChangeTransactionRequest, OperationsResponse } from '@portolens/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import i18next from 'i18next';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { accessibilityProblems } from '../../test/accessibility';
import {
  account,
  accountsAnswer,
  categoriesAnswer,
  category,
  ledger,
  opening,
  operationsAnswer,
  READ_ACCOUNTS,
  READ_CATEGORIES,
  READ_OPERATIONS,
  transaction,
} from '../../test/ledger';
import { mockApi } from '../../test/mock-api';
import { problemResponse } from '../../test/problem-response';
import { renderApp } from '../../test/render-app';
import {
  alertText,
  choose,
  chooseAction,
  field,
  heading,
  outcome,
  press,
  type,
  typeKey,
} from '../../test/screen';
import { signedInWithWorkspace, WORKSPACE } from '../../test/session';

type Operation = OperationsResponse['items'][number];
type Transaction = ReturnType<typeof transaction>;

const ARCHIVED_AT = '2026-12-20T10:00:00.000Z';
const HOME = category({ id: '01a28e7a-fabf-772f-92bb-ad9e43230402', name: 'Home' });
const OLD = category({
  id: '01a28e7a-fabf-772f-92bb-ad9e43230403',
  name: 'Old',
  archivedAt: ARCHIVED_AT,
});
const OLDER = category({
  id: '01a28e7a-fabf-772f-92bb-ad9e43230404',
  name: 'Older',
  archivedAt: ARCHIVED_AT,
});
const CLOSED = account({
  id: '01a28e7a-fabf-772f-92bb-ad9e43230304',
  name: 'Closed',
  archivedAt: ARCHIVED_AT,
});
const CLOSED_TOO = account({
  id: '01a28e7a-fabf-772f-92bb-ad9e43230305',
  name: 'Closed too',
  archivedAt: ARCHIVED_AT,
});

const MARKET = transaction({ version: 3 });
const CHANGE = `PUT /api/v1/workspaces/${WORKSPACE.id}/transactions/${MARKET.id}` as const;
const READ_ONE = `${READ_OPERATIONS}/${MARKET.id}` as const;

const euros = (amount: string) => ({ amount, currency: 'EUR' }) as const;
const line = (number: number, categoryId: string, amount: string, note: string | null = null) => ({
  id: `01a28e7a-fabf-772f-92bb-ad9e432306${10 + number}`,
  categoryId,
  amount: euros(amount),
  note,
});
/** A receipt with a discount. */
const RECEIPT = transaction({
  version: 3,
  amount: euros('-84.20'),
  lines: [
    line(1, category().id, '-60.00', 'With the coupon'),
    line(2, HOME.id, '-29.20'),
    line(3, category().id, '5.00'),
  ],
});

/** What the API expects for an operation that nobody changes. */
const requestOf = ({ accountId, date, amount, label, note, isFixed, lines }: Transaction) => ({
  accountId,
  date,
  amount: amount.amount,
  label,
  note,
  isFixed,
  lines: lines.map((ofTheOperation) => ({
    ...ofTheOperation,
    amount: ofTheOperation.amount.amount,
  })),
});

/** The request with its amounts as numbers: `-45.9` is `-45.90`. */
const comparable = (request: unknown) => {
  const { amount, lines, ...others } = request as ChangeTransactionRequest;
  return {
    ...others,
    amount: Number(amount),
    lines: lines.map((sent) => ({ ...sent, amount: Number(sent.amount) })),
  };
};

/** Opens the page. `store` changes the operation from then on, and what the list has. */
async function openPage(operation: Transaction = MARKET) {
  let stored = operation;
  let listed: Operation[] = [operation, opening()];
  const api = mockApi({
    'GET /api/v1/me': signedInWithWorkspace,
    ...ledger,
    [READ_ACCOUNTS]: () => accountsAnswer(account(), CLOSED, CLOSED_TOO),
    [READ_CATEGORIES]: () => categoriesAnswer(category(), HOME, OLD, OLDER),
    [READ_OPERATIONS]: () => operationsAnswer(listed),
    [READ_ONE]: () => Response.json(stored),
  });
  renderApp(`/workspaces/${WORKSPACE.id}/operations`);
  await heading('Operations');
  const store = (changed: Transaction, inTheList: Operation[] = [changed, opening()]) => {
    stored = changed;
    listed = inTheList;
  };
  api.answers[CHANGE] = () => {
    const saved = { ...stored, version: stored.version + 1 };
    store(saved);
    return Response.json(saved);
  };
  return { ...api, store };
}

async function openForm(operation?: Transaction) {
  const api = await openPage(operation);
  const button = screen.getByRole('button', { name: 'Change “Market”' });
  button.focus();
  press('Change “Market”');
  await waitFor(() => {
    expect(document.activeElement).toBe(field('Date'));
  });
  return api;
}

const dialog = () => screen.queryByRole('dialog', { name: 'Change the operation' });
const more = () =>
  screen.getByText<HTMLElement>('Fixed charge, note').closest('details') ?? expect.fail();
const lines = () =>
  within(screen.getByRole('group', { name: 'Split' }))
    .getAllByRole<HTMLInputElement>('combobox')
    .map(({ value }, index) => [value, field(`Amount of line ${index + 1}`).value]);

describe('change of an operation (ADR 0048)', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-30T12:00:00Z') });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('opens with a press on the line, then says that it is saved', async () => {
    const { answers, sentTo, store, versionsSentTo } = await openForm();
    expect(await accessibilityProblems()).toEqual([]);
    expect(screen.getByRole<HTMLInputElement>('radio', { name: 'Expense' }).checked).toBe(true);
    expect(field('Account').textContent).toBe('Everyday');
    expect(field('Date').value).toBe('12/28/2026');
    expect(field('Amount, in euros').value).toBe('45.90');
    expect(field('Label').value).toBe('Market');
    expect(field('Category').value).toBe('Groceries');
    expect(screen.queryByRole('checkbox', { name: 'Add another one' })).toBeNull();
    const saved = { ...MARKET, label: 'Saturday market', version: 4 };
    answers[CHANGE] = () => {
      store(saved);
      return Response.json(saved);
    };

    type('Label', 'Saturday market');
    press('Save');

    await outcome('“Saturday market” has been saved.');
    expect(sentTo(CHANGE).map(comparable)).toEqual([comparable(requestOf(saved))]);
    expect(versionsSentTo(CHANGE)).toEqual(['"3"']);
    expect(dialog()).toBeNull();
    await waitFor(() => {
      expect(document.activeElement).toBe(
        screen.getByRole('button', { name: 'Change “Saturday market”' }),
      );
    });
  });

  it('opens from the menu of the line too', async () => {
    await openPage();

    chooseAction('Actions for Market', 'Change');

    expect(dialog()).not.toBeNull();
    expect(field('Label').value).toBe('Market');
  });

  it('has nothing to change on an opening nor on a voided operation', async () => {
    await openPage({ ...MARKET, voidedAt: ARCHIVED_AT });

    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    expect(within(screen.getByRole('main')).queryAllByRole('button', { name: /Market/ })).toEqual(
      [],
    );
    expect(screen.queryAllByRole('button', { name: /^Actions for/ })).toEqual([]);
  });

  it.each(['en', 'fr'] as const)(
    'sends back what it does not change: the lines, their notes and their signs (%s)',
    async (language) => {
      const { sentTo } = await openForm(RECEIPT);
      // The date keeps the focus, although the amount is split.
      expect(lines()).toEqual([
        ['Groceries', '60.00'],
        ['Home', '29.20'],
        ['Groceries', '-5.00'],
      ]);
      if (language === 'fr') {
        press('Cancel');
        await i18next.changeLanguage('fr');
        await heading('Opérations');
        press('Modifier « Market »');
        expect(field('Montant de la ligne 2').value).toBe('29,20');
      }

      press(language === 'fr' ? 'Enregistrer' : 'Save');

      await outcome(language === 'fr' ? '« Market » est enregistrée.' : '“Market” has been saved.');
      expect(sentTo(CHANGE).map(comparable)).toEqual([comparable(requestOf(RECEIPT))]);
    },
  );

  it('opens an income as an income', async () => {
    const refund = transaction({ amount: euros('12.00') });
    const { sentTo } = await openForm(refund);

    expect(screen.getByRole<HTMLInputElement>('radio', { name: 'Income' }).checked).toBe(true);
    expect(field('Amount, in euros').value).toBe('12.00');
    press('Save');

    await outcome('“Market” has been saved.');
    expect(sentTo(CHANGE).map(comparable)).toEqual([comparable(requestOf(refund))]);
  });

  it('splits an amount, whose first line stays the same one', async () => {
    const { sentTo } = await openForm();

    press('Split between several categories');
    expect(document.activeElement).toBe(field('Amount of line 1'));
    type('Amount of line 1', '40');
    type('Category of line 2', 'home');
    typeKey('Enter');
    type('Amount of line 2', '5.90');
    press('Save');

    await outcome('“Market” has been saved.');
    const [kept] = MARKET.lines;
    expect(sentTo(CHANGE).map((sent) => comparable(sent).lines)).toEqual([
      [
        { id: kept?.id, categoryId: category().id, amount: -40, note: null },
        { categoryId: HOME.id, amount: -5.9, note: null },
      ],
    ]);
  });

  it('gives all of the amount to the line that is left alone', async () => {
    const { sentTo } = await openForm(RECEIPT);

    press('Remove line 3');
    press('Remove line 2');
    press('Save');

    await outcome('“Market” has been saved.');
    expect(sentTo(CHANGE).map((sent) => comparable(sent).lines)).toEqual([
      [
        {
          id: RECEIPT.lines[0]?.id,
          categoryId: category().id,
          amount: -84.2,
          note: 'With the coupon',
        },
      ],
    ]);
  });

  it.each([
    ['nothing', {}, false],
    ['a fixed charge', { isFixed: true }, true],
    ['a note', { note: 'First line\nSecond line' }, true],
  ])('unfolds what the operation has: %s', async (_label, changes, isOpen) => {
    await openForm({ ...MARKET, ...changes });

    expect(more().open).toBe(isOpen);
  });

  it('keeps the words of a note of several lines apart', async () => {
    await openForm({ ...MARKET, note: 'First line\nSecond line' });

    expect(field('Note (optional)').value).toBe('First line Second line');
  });

  it('keeps an archived account and an archived category, without offering the others', async () => {
    const { sentTo } = await openForm({
      ...MARKET,
      accountId: CLOSED.id,
      lines: [line(1, OLD.id, '-45.90')],
    });
    expect(field('Account').textContent).toBe('Closed (archived)');
    expect(field('Category').value).toBe('Old (archived)');

    type('Category', 'ol');
    expect(screen.getAllByRole('option').map(({ textContent }) => textContent)).toEqual([
      'Old (archived)',
    ]);
    typeKey('Enter');
    choose('Account', 'Closed (archived)');
    expect(screen.queryByRole('option', { name: /Closed too/ })).toBeNull();
    type('Label', 'Old market');
    press('Save');

    await waitFor(() => {
      expect(sentTo(CHANGE)).toMatchObject([
        { accountId: CLOSED.id, label: 'Old market', lines: [{ categoryId: OLD.id }] },
      ]);
    });
  });

  it('keeps what was typed after a conflict, even when the operation has left the list', async () => {
    // Base UI complains about a list whose first value changes while it is open.
    const error = vi.spyOn(console, 'error');
    const { answers, sentTo, store, versionsSentTo } = await openForm({
      ...RECEIPT,
      accountId: CLOSED.id,
    });
    const theirs = transaction({
      version: 4,
      label: 'Fair',
      date: '2026-11-30',
      amount: euros('-90.00'),
      isFixed: true,
      note: 'Changed by someone else',
      lines: [line(1, category().id, '-50.00', 'With the coupon'), line(4, HOME.id, '-40.00')],
    });
    const save = answers[CHANGE];
    answers[CHANGE] = () => {
      store(theirs, [opening()]);
      return problemResponse(412, 'CONCURRENT_MODIFICATION');
    };
    type('Label', 'Big market');

    press('Save');

    expect(await alertText()).toBe(
      'This item has been changed in the meantime. Check its current state, then try again.',
    );
    expect(screen.queryAllByRole('listitem', { hidden: true })).toHaveLength(1);
    expect(screen.getByText(/^It is now:/).textContent).toBe(
      'It is now: Fair · November 30, 2026 · -€90.00 · Everyday · Groceries, Home · Fixed · Changed by someone else. Save again to replace it.',
    );
    expect(field('Label').value).toBe('Big market');
    // Nor does what was not touched follow the change of someone else.
    choose('Account', 'Closed (archived)');
    expect(field('Date').value).toBe('12/28/2026');
    expect(field('Note (optional)').value).toBe('');
    expect(lines()).toHaveLength(3);
    expect(error).not.toHaveBeenCalled();

    answers[CHANGE] = save;
    press('Save');

    await outcome('“Fair” has been saved.');
    expect(versionsSentTo(CHANGE)).toEqual(['"3"', '"4"']);
    expect(sentTo(CHANGE)[1]).toMatchObject({
      accountId: CLOSED.id,
      isFixed: false,
      note: null,
    });
    // The API knows neither the second line nor the third any more: they are new ones.
    expect(sentTo(CHANGE).map((sent) => comparable(sent).lines.map(({ id }) => id))).toEqual([
      RECEIPT.lines.map(({ id }) => id),
      [RECEIPT.lines[0]?.id, undefined, undefined],
    ]);
  });

  it('accepts the day when it opens, on a page that is open since the day before', async () => {
    const { sentTo } = await openPage();
    vi.setSystemTime(new Date('2026-12-31T12:00:00Z'));
    press('Change “Market”');

    type('Date', '12/31/2026');
    press('Save');

    await waitFor(() => {
      expect(sentTo(CHANGE)).toMatchObject([{ date: '2026-12-31' }]);
    });
  });

  it('says that the operation has been voided in the meantime', async () => {
    const { answers, store } = await openForm();
    answers[CHANGE] = () => {
      store({ ...MARKET, voidedAt: ARCHIVED_AT, version: 4 });
      return problemResponse(412, 'CONCURRENT_MODIFICATION');
    };

    press('Save');

    expect(
      await screen.findByText('It is voided now, and can no longer be changed.'),
    ).toBeDefined();
    answers[CHANGE] = () => problemResponse(422, 'OPERATION_VOIDED');
    press('Save');
    await waitFor(async () => {
      expect(await alertText()).toBe('This operation is voided: it can no longer change.');
    });
  });

  it('asks before losing what was typed, and nothing when it is as it was', async () => {
    await openForm(RECEIPT);
    type('Label', 'Fair');
    typeKey('Escape');
    expect(await screen.findByRole('alertdialog')).toBeDefined();
    press('Keep typing');
    type('Label', 'Market');

    typeKey('Escape');

    await waitFor(() => {
      expect(dialog()).toBeNull();
    });
  });

  it('gives the focus to the heading when a new date moves the line', async () => {
    const { answers, store } = await openForm();
    const moved = { ...MARKET, date: '2026-12-15', version: 4 };
    answers[CHANGE] = () => {
      store(moved);
      return Response.json(moved);
    };
    type('Date', '12/15/2026');

    press('Save');

    await outcome('“Market” has been saved.');
    expect(document.activeElement).toBe(await heading('Operations'));
  });
});
