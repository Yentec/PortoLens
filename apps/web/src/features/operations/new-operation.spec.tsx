import type { AccountResponse, TransactionRequest } from '@portolens/contracts';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import i18next from 'i18next';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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
  descriptionOf,
  field,
  heading,
  outcome,
  press,
  pressOutside,
  type,
  typeKey,
} from '../../test/screen';
import { signedInWithWorkspace, WORKSPACE } from '../../test/session';

const PATH = `/api/v1/workspaces/${WORKSPACE.id}` as const;
const CREATE = `POST ${PATH}/transactions` as const;
const ARCHIVED_AT = '2026-12-20T10:00:00.000Z';
const JOINT = account({ id: '01a28e7a-fabf-772f-92bb-ad9e43230302', name: 'Joint' });
const BROKER = account({
  id: '01a28e7a-fabf-772f-92bb-ad9e43230303',
  name: 'Broker',
  kind: 'INVESTMENT',
});
const CLOSED = account({
  id: '01a28e7a-fabf-772f-92bb-ad9e43230304',
  name: 'Closed',
  archivedAt: ARCHIVED_AT,
});
const SALARY = category({
  id: '01a28e7a-fabf-772f-92bb-ad9e43230404',
  name: 'Salary',
  kind: 'INCOME',
});
const OLD = category({
  id: '01a28e7a-fabf-772f-92bb-ad9e43230403',
  name: 'Old',
  archivedAt: ARCHIVED_AT,
});

async function openPage(
  accounts: AccountResponse[] = [BROKER, CLOSED, account(), JOINT],
  search = '',
) {
  let number = 0;
  const api = mockApi({
    'GET /api/v1/me': signedInWithWorkspace,
    ...ledger,
    [READ_ACCOUNTS]: () => accountsAnswer(...accounts),
    [READ_CATEGORIES]: () => categoriesAnswer(category(), OLD, SALARY),
    [`${READ_OPERATIONS}?accountId=${JOINT.id}`]: () => operationsAnswer([]),
    [CREATE]: () => {
      number += 1;
      const { lines: _lines, ...sent } = api.sentTo(CREATE).at(-1) as TransactionRequest;
      const added = transaction({
        ...sent,
        id: `01a28e7a-fabf-772f-92bb-ad9e432305${10 + number}`,
        // The API always writes the cents.
        amount: { amount: Number(sent.amount).toFixed(2), currency: 'EUR' },
      });
      api.answers[READ_OPERATIONS] = () => operationsAnswer([added, opening()]);
      return Response.json(added, { status: 201 });
    },
  });
  renderApp(`/workspaces/${WORKSPACE.id}/operations${search}`);
  await heading('Operations');
  return api;
}

async function openForm(...page: Parameters<typeof openPage>) {
  const api = await openPage(...page);
  screen.getByRole('button', { name: 'Add an operation' }).focus();
  press('Add an operation');
  await waitFor(() => {
    expect(document.activeElement).toBe(field('Date'));
  });
  return api;
}

function fill({ amount = '45,90', label = 'Market', category: name = 'groc' } = {}): void {
  type('Amount, in euros', amount);
  type('Label', label);
  type('Category', name);
  typeKey('Enter');
}

const isExpense = () => screen.getByRole<HTMLInputElement>('radio', { name: 'Expense' }).checked;
const isOpen = () => screen.queryByRole('dialog', { name: 'Add an operation' }) !== null;

describe('new operation (ADR 0048)', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-30T12:00:00Z') });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('starts on its date, then sends an expense below zero', async () => {
    const { sentTo } = await openForm();
    const date = field('Date');
    expect(date.value).toBe('12/30/2026');
    // What is typed replaces the whole of it.
    expect([date.selectionStart, date.selectionEnd]).toEqual([0, 10]);
    type('Date', '12/28');
    fill();

    press('Save');

    await outcome('“Market” has been added: -€45.90');
    expect(sentTo(CREATE)).toEqual([
      {
        accountId: account().id,
        date: '2026-12-28',
        amount: '-45.90',
        label: 'Market',
        note: null,
        isFixed: false,
        lines: [{ categoryId: category().id, amount: '-45.90', note: null }],
      },
    ]);
    expect(isOpen()).toBe(false);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Add an operation' }));
    expect(screen.getAllByRole('listitem')[0]?.textContent).toContain('Market');
  });

  it('starts on the day when it opens, on a page that is open since the day before', async () => {
    await openPage();

    vi.setSystemTime(new Date('2026-12-31T12:00:00Z'));
    press('Add an operation');

    expect(field('Date').value).toBe('12/31/2026');
  });

  it('sends an income, a fixed charge and a note', async () => {
    const { sentTo } = await openForm();
    fireEvent.click(screen.getByRole('radio', { name: 'Income' }));
    fill({ amount: '2 350', label: 'Pay', category: 'sal' });
    fireEvent.click(screen.getByText('Fixed charge, note'));
    fireEvent.click(field('Fixed charge: comes back regularly, like a rent'));
    type('Note (optional)', ' With the bonus ');

    press('Save');

    await outcome('“Pay” has been added: +€2,350.00');
    expect(sentTo(CREATE)).toMatchObject([
      {
        amount: '2350',
        note: 'With the bonus',
        isFixed: true,
        lines: [{ categoryId: SALARY.id, amount: '2350', note: null }],
      },
    ]);
  });

  it('becomes an income or an expense with the sign that is typed, which does not stay', async () => {
    await openForm();
    expect(isExpense()).toBe(true);

    type('Amount, in euros', '+20');
    expect(isExpense()).toBe(false);
    expect(field('Amount, in euros').value).toBe('20');

    type('Amount, in euros', '205');
    expect(isExpense()).toBe(false);

    type('Amount, in euros', '-205');
    expect(isExpense()).toBe(true);
    expect(field('Amount, in euros').value).toBe('205');
  });

  it('asks again for what is missing, on the first field', async () => {
    const { sentTo } = await openForm();
    type('Amount, in euros', '0');

    press('Save');

    expect(await alertText()).toBe('Some of the information entered is not valid.');
    expect(document.activeElement).toBe(field('Amount, in euros'));
    expect(field('Amount, in euros').value).toBe('0');
    expect(descriptionOf('Amount, in euros')).toBe('An amount such as 45.90, other than zero.');
    expect(descriptionOf('Label')).toBe('Enter a label of 1 to 200 characters.');
    expect(descriptionOf('Category')).toBe('Choose a category.');
    expect(field('Date').getAttribute('aria-invalid')).toBe('false');
    expect(sentTo(CREATE)).toEqual([]);
  });

  it('keeps what was typed when the API refuses it', async () => {
    const { answers } = await openForm();
    answers[CREATE] = () => problemResponse(422, 'DATE_BEFORE_OPENING');
    fill();

    press('Save');

    expect(await alertText()).toContain('not tracked yet');
    expect(field('Amount, in euros').value).toBe('45,90');
    expect(field('Category').value).toBe('Groceries');
  });

  it('has the accounts and the categories that accept an operation', async () => {
    await openForm();
    const options = () => screen.getAllByRole('option').map(({ textContent }) => textContent);

    fireEvent.click(field('Account'));
    expect(options()).toEqual(['Everyday', 'Joint']);
    pressOutside();
    await waitFor(() => {
      expect(screen.queryByRole('option')).toBeNull();
    });

    fireEvent.mouseDown(field('Category'));
    fireEvent.click(field('Category'));
    expect(options()).toEqual(['Groceries', 'Salary']);
    const list = within(screen.getByRole('listbox'));
    expect(list.getAllByRole('group').map(({ textContent }) => textContent)).toEqual([
      'ExpensesGroceries',
      'IncomeSalary',
    ]);
  });

  it('starts with the account of the filter, otherwise with the last one', async () => {
    await openForm(undefined, `?accountId=${JOINT.id}`);
    expect(field('Account').textContent).toBe('Joint');
    press('Cancel');
    press('Filters (1)');
    press('Clear the filters');
    fireEvent.click(await screen.findByRole('button', { name: 'Filters' }));
    await screen.findByText('Market');
    press('Add an operation');
    expect(field('Account').textContent).toBe('Everyday');
    choose('Account', 'Joint');
    fill();
    press('Save');
    await outcome('“Market” has been added: -€45.90');

    press('Add an operation');

    expect(field('Account').textContent).toBe('Joint');
  });

  it('is not there without an account that accepts one', async () => {
    await openPage([BROKER, CLOSED]);

    expect(screen.queryByRole('button', { name: 'Add an operation' })).toBeNull();
  });

  it('is in French too', async () => {
    await openForm();

    await i18next.changeLanguage('fr');

    expect(await screen.findByRole('dialog', { name: 'Ajouter une opération' })).toBeDefined();
    expect(field('Montant, en euros')).toBeDefined();
  });

  describe('in a series', () => {
    it('keeps the account and the date, says what was added, and goes back to the date', async () => {
      // The account of the operation, and not the one of the filter.
      const { sentTo } = await openForm(undefined, `?accountId=${JOINT.id}`);
      choose('Account', 'Everyday');
      type('Date', '12/3');
      fill({ amount: '+45,90' });
      fireEvent.click(field('Add another one'));

      press('Save');

      const dialog = screen.getByRole('dialog', { name: 'Add an operation' });
      await within(dialog).findByText('“Market” has been added: +€45.90');
      expect(document.activeElement).toBe(field('Date'));
      expect(field('Date').value).toBe('12/03/2026');
      expect(field('Date').selectionEnd).toBe(10);
      expect(field('Account').textContent).toBe('Everyday');
      expect(['Amount, in euros', 'Label', 'Category'].map((name) => field(name).value)).toEqual([
        '',
        '',
        '',
      ]);
      expect(isExpense()).toBe(true);
      expect(field('Add another one').checked).toBe(true);

      fill({ label: 'Bakery' });
      fireEvent.click(field('Add another one'));
      press('Save');

      await outcome('“Bakery” has been added: -€45.90');
      expect(isOpen()).toBe(false);
      expect(sentTo(CREATE)).toMatchObject([
        { label: 'Market', date: '2026-12-03', accountId: account().id },
        { label: 'Bakery', date: '2026-12-03', accountId: account().id },
      ]);
    });

    it('is still chosen the next time', async () => {
      await openForm();
      fireEvent.click(field('Add another one'));
      press('Cancel');

      press('Add an operation');

      expect(field('Add another one').checked).toBe(true);
    });
  });

  describe('given up', () => {
    const question = () => screen.queryByRole('alertdialog', { name: 'Leave without saving?' });

    it.each([
      ['Escape', () => typeKey('Escape')],
      ['a press outside', pressOutside],
    ])('asks nothing with %s when there is nothing to lose', async (_label, leave) => {
      await openForm();
      // Not a part of the operation.
      fireEvent.click(field('Add another one'));
      type('Label', 'Market');
      type('Label', '');

      leave();

      await waitFor(() => {
        expect(isOpen()).toBe(false);
      });
      expect(question()).toBeNull();
    });

    it.each([
      ['Escape', () => typeKey('Escape')],
      ['a press outside', pressOutside],
    ])('asks first with %s once something is typed', async (_label, leave) => {
      await openForm();
      // An amount that cannot be read is typed all the same.
      type('Amount, in euros', '1,234');

      leave();

      await waitFor(() => {
        expect(question()).not.toBeNull();
      });
      press('Keep typing');
      await waitFor(() => {
        expect(question()).toBeNull();
      });
      expect(field('Amount, in euros').value).toBe('1,234');

      field('Amount, in euros').focus();
      leave();
      await waitFor(() => {
        expect(question()).not.toBeNull();
      });
      press('Leave');
      await waitFor(() => {
        expect(isOpen()).toBe(false);
      });
    });

    it('asks nothing with its button, which says what it does', async () => {
      const { sentTo } = await openForm();
      fill();

      press('Cancel');

      expect(isOpen()).toBe(false);
      expect(question()).toBeNull();
      expect(sentTo(CREATE)).toEqual([]);
    });

    it('asks nothing after an operation of a series', async () => {
      await openForm();
      fill();
      fireEvent.click(field('Add another one'));
      press('Save');
      await screen.findByText('“Market” has been added: -€45.90');

      typeKey('Escape');

      await waitFor(() => {
        expect(isOpen()).toBe(false);
      });
    });

    it('forgets its question when the operation has been added in the meantime', async () => {
      const answer = Promise.withResolvers<undefined>();
      const { answers } = await openForm();
      const add = answers[CREATE] ?? expect.fail();
      answers[CREATE] = async () => {
        await answer.promise;
        return add();
      };
      fill();
      fireEvent.click(field('Add another one'));
      press('Save');
      typeKey('Escape');
      await waitFor(() => {
        expect(question()).not.toBeNull();
      });

      answer.resolve(undefined);

      await waitFor(() => {
        expect(question()).toBeNull();
      });
      expect(isOpen()).toBe(true);
    });
  });
});
