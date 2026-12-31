import type { TransactionRequest } from '@portolens/contracts';
import { render, screen, waitFor, within } from '@testing-library/react';
import i18next from 'i18next';
import { describe, expect, it, vi } from 'vitest';

import {
  categoriesAnswer,
  category,
  ledger,
  READ_CATEGORIES,
  transaction,
} from '../../test/ledger';
import { mockApi } from '../../test/mock-api';
import { renderApp } from '../../test/render-app';
import {
  alertText,
  descriptionOf,
  field,
  heading,
  outcome,
  press,
  type,
  typeKey,
} from '../../test/screen';
import { signedInWithWorkspace, WORKSPACE } from '../../test/session';
import { SplitFields } from './split-fields';

const CREATE = `POST /api/v1/workspaces/${WORKSPACE.id}/transactions` as const;
const HOME = category({ id: '01a28e7a-fabf-772f-92bb-ad9e43230402', name: 'Home' });
const GIFTS = category({ id: '01a28e7a-fabf-772f-92bb-ad9e43230405', name: 'Gifts' });
const SPLIT = 'Split between several categories';

async function openForm({ amount = '84,20', category: name = 'groc' } = {}) {
  const api = mockApi({
    'GET /api/v1/me': signedInWithWorkspace,
    ...ledger,
    [READ_CATEGORIES]: () => categoriesAnswer(category(), HOME, GIFTS),
    [CREATE]: () => Response.json(transaction({ label: 'Market' }), { status: 201 }),
  });
  renderApp(`/workspaces/${WORKSPACE.id}/operations`);
  await heading('Operations');
  press('Add an operation');
  await waitFor(() => {
    expect(document.activeElement).toBe(field('Date'));
  });
  if (amount) {
    type('Amount, in euros', amount);
  }
  if (name) {
    chooseCategory('Category', name);
  }
  return {
    ...api,
    sent: () =>
      (api.sentTo(CREATE) as TransactionRequest[]).map(({ amount, lines }) => [
        amount,
        ...lines.map((line) => [line.categoryId, line.amount, line.note]),
      ]),
  };
}

function chooseCategory(label: string, search: string): void {
  type(label, search);
  typeKey('Enter');
}
const categoryOf = (number: number) => `Category of line ${number}`;
const amountOf = (number: number) => `Amount of line ${number}`;
/** What is said to be left to split. */
const rest = () =>
  screen
    .getAllByRole('status')
    .map(({ textContent }) => textContent)
    .find((text) => /left|split|much|first/.test(text));
const lines = () =>
  within(screen.getByRole('group', { name: 'Split' }))
    .getAllByRole<HTMLInputElement>('combobox')
    .map(({ value }, index) => [value, field(amountOf(index + 1)).value]);

describe('split of an operation (ADR 0048)', () => {
  it('starts with the category that is chosen, on its amount', async () => {
    await openForm();

    press(SPLIT);

    expect(lines()).toEqual([
      ['Groceries', ''],
      ['', ''],
    ]);
    expect(document.activeElement).toBe(field(amountOf(1)));
    expect(rest()).toBe('€84.20 left');
    // Nothing is split yet: the rest is all of it.
    expect(screen.queryByRole('button', { name: /^Put the rest/ })).toBeNull();
  });

  it('starts on the category when none is chosen', async () => {
    await openForm({ category: '' });

    press(SPLIT);

    expect(document.activeElement).toBe(field(categoryOf(1)));
  });

  it('puts the rest on the empty line when asked, then sends every line', async () => {
    const { sent } = await openForm();
    type('Label', 'Market');
    press(SPLIT);

    type(amountOf(1), '60');
    expect(rest()).toBe('€24.20 left');
    expect(lines()).toEqual([
      ['Groceries', '60'],
      ['', ''],
    ]);
    press('Put the rest (€24.20) on line 2');

    expect(field(amountOf(2)).value).toBe('24.20');
    expect(rest()).toBe('All of it is split.');
    expect(document.activeElement).toBe(field(categoryOf(2)));
    expect(screen.queryByRole('button', { name: /^Put the rest/ })).toBeNull();
    chooseCategory(categoryOf(2), 'home');
    press('Save');

    await outcome('“Market” has been added: -€45.90');
    expect(sent()).toEqual([['-84.20', [category().id, '-60', null], [HOME.id, '-24.20', null]]]);
  });

  it('accepts a discount, and gives its sign to every line of an income', async () => {
    const { sent } = await openForm({ amount: '+84,20' });
    type('Label', 'Market');
    press(SPLIT);
    type(amountOf(1), '90');
    expect(rest()).toBe('€5.80 too much');
    expect(screen.queryByRole('button', { name: /^Put the rest/ })).toBeNull();
    type(amountOf(2), '-5,80');
    expect(rest()).toBe('All of it is split.');
    chooseCategory(categoryOf(2), 'gifts');

    press('Save');

    await outcome('“Market” has been added: -€45.90');
    expect(sent()).toEqual([['84.20', [category().id, '90', null], [GIFTS.id, '-5.80', null]]]);
  });

  it('O2: is not sent while it does not add up to the amount', async () => {
    const { sentTo } = await openForm();
    type('Label', 'Market');
    press(SPLIT);
    chooseCategory(categoryOf(2), 'home');
    type(amountOf(1), '60');
    type(amountOf(2), '20');

    press('Save');

    expect(await alertText()).toBe('Some of the information entered is not valid.');
    expect(document.activeElement).toBe(field(amountOf(1)));
    expect(descriptionOf(amountOf(2))).toBe(
      'The split does not add up to the amount of the operation.',
    );
    expect(sentTo(CREATE)).toEqual([]);

    // The mark goes with the mistake.
    type(amountOf(2), '24,2');
    expect(field(amountOf(1)).getAttribute('aria-invalid')).toBe('false');
    expect(
      screen.queryByText('The split does not add up to the amount of the operation.'),
    ).toBeNull();
  });

  it('points at the line that lacks something, even once another one is removed', async () => {
    const { sentTo } = await openForm();
    type('Label', 'Market');
    press(SPLIT);
    press('Add a line');
    expect(document.activeElement).toBe(field(categoryOf(3)));
    chooseCategory(categoryOf(3), 'gifts');
    type(amountOf(1), '60');
    type(amountOf(2), '0');
    type(amountOf(3), '24,20');

    press('Save');

    await alertText();
    const marks = () =>
      [categoryOf, amountOf].map((name) =>
        lines().map((_line, index) => field(name(index + 1)).getAttribute('aria-invalid')),
      );
    expect(marks()).toEqual([
      ['false', 'true', 'false'],
      ['false', 'true', 'false'],
    ]);
    expect(document.activeElement).toBe(field(categoryOf(2)));
    expect(descriptionOf(amountOf(2))).toBe(
      'Choose a category and enter an amount other than zero on each line.',
    );
    expect(sentTo(CREATE)).toEqual([]);

    press('Remove line 2');

    expect(lines()).toEqual([
      ['Groceries', '60'],
      ['Gifts', '24,20'],
    ]);
    expect(marks()).toEqual([
      ['false', 'false'],
      ['false', 'false'],
    ]);
    expect(document.activeElement).toBe(field(categoryOf(2)));
  });

  it('is over when one line is left, which has all of the amount', async () => {
    const { sent } = await openForm();
    type('Label', 'Market');
    press(SPLIT);
    chooseCategory(categoryOf(2), 'home');
    type(amountOf(2), '20');

    press('Remove line 1');

    expect(screen.queryByRole('group', { name: 'Split' })).toBeNull();
    expect(field('Category').value).toBe('Home');
    expect(document.activeElement).toBe(field('Category'));
    press('Save');
    await outcome('“Market” has been added: -€45.90');
    expect(sent()).toEqual([['-84.20', [HOME.id, '-84.20', null]]]);
  });

  it.each(['', '1,234', '0'])('asks for the amount first (%s)', async (amount) => {
    await openForm({ amount });

    press(SPLIT);
    type(amountOf(1), '60');

    expect(rest()).toBe('Enter the amount first.');
    expect(screen.queryByRole('button', { name: /^Put the rest/ })).toBeNull();
  });

  it.each([
    [49, 1],
    [50, 0],
  ])('has fifty lines at most, as the API (%i)', (count, buttons) => {
    render(
      <SplitFields
        lines={Array.from({ length: count }, (_line, key) => ({ key, categoryId: '', amount: '' }))}
        onChange={vi.fn()}
        total="84.20"
        direction="EXPENSE"
        categoryOptions={[]}
        takesFocus={false}
      />,
    );

    expect(screen.queryAllByText('Add a line')).toHaveLength(buttons);
  });

  it('has nothing to lose while its lines are empty', async () => {
    await openForm({ amount: '', category: '' });
    press(SPLIT);

    typeKey('Escape');

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('is in French too', async () => {
    await openForm();
    press(SPLIT);
    type(amountOf(1), '60');

    await i18next.changeLanguage('fr');

    expect(await screen.findByText('Reste 24,20 €')).toBeDefined();
    press('Mettre le reste (24,20\u00a0€) sur la ligne 2');
    expect(field('Montant de la ligne 2').value).toBe('24,20');
  });
});
