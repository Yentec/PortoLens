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
import { alertText, choose, field, heading, press, type, typeKey } from '../../test/screen';
import { signedInWithWorkspace, WORKSPACE } from '../../test/session';

const PAGE = `/workspaces/${WORKSPACE.id}/operations`;
const ARCHIVED_AT = '2026-12-20T10:00:00.000Z';
const JOINT = account({ id: '01a28e7a-fabf-772f-92bb-ad9e43230302', name: 'Joint' });
const HOME = category({ id: '01a28e7a-fabf-772f-92bb-ad9e43230402', name: 'Home' });
const OLD = category({
  id: '01a28e7a-fabf-772f-92bb-ad9e43230403',
  name: 'Old',
  archivedAt: ARCHIVED_AT,
});

const euros = (amount: string) => ({ amount, currency: 'EUR' }) as const;
const line = (categoryId: string, amount: string) => ({
  id: '01a28e7a-fabf-772f-92bb-ad9e43230601',
  categoryId,
  amount: euros(amount),
  note: null,
});
const numbered = (number: number) =>
  transaction({
    id: `01a28e7a-fabf-772f-92bb-ad9e432307${String(number).padStart(2, '0')}`,
    label: `Operation ${number}`,
  });

/** The operations that the API gives for these filters. */
const reading = (query: string) => `${READ_OPERATIONS}?${query}` as const;

async function openPage(answers: Parameters<typeof mockApi>[0] = {}, search = '') {
  const api = mockApi({
    'GET /api/v1/me': signedInWithWorkspace,
    ...ledger,
    [READ_ACCOUNTS]: () => accountsAnswer(account(), JOINT),
    [READ_CATEGORIES]: () => categoriesAnswer(category(), HOME, OLD),
    ...answers,
  });
  const app = renderApp(`${PAGE}${search}`);
  await heading('Operations');
  return { ...api, ...app, currentSearch: () => app.router.state.location.searchStr };
}

/** What each day has: its name, then its lines. */
const days = () =>
  screen.queryAllByRole('heading', { level: 2 }).map((day) => [
    day.textContent,
    ...within(day.closest('section') ?? expect.fail())
      .getAllByRole('listitem')
      .map((item) =>
        [...item.querySelectorAll('p')].map(({ textContent }) => textContent).join(' | '),
      ),
  ]);
const labels = () => screen.queryAllByRole('listitem').map((item) => item.querySelector('span'));
const shows = (...expected: string[]) =>
  waitFor(() => {
    expect(labels().map((label) => label?.textContent)).toEqual(expected);
  });

describe('operations page (ADR 0048)', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-30T12:00:00Z') });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows the operations day by day, with their categories, their account and their sign', async () => {
    await openPage({
      [READ_OPERATIONS]: () =>
        operationsAnswer([
          transaction({
            id: '01a28e7a-fabf-772f-92bb-ad9e43230503',
            label: 'Supermarket',
            amount: euros('-80.00'),
            lines: [
              line(category().id, '-50.00'),
              line(HOME.id, '-20.00'),
              line(category().id, '-10.00'),
            ],
          }),
          transaction({
            id: '01a28e7a-fabf-772f-92bb-ad9e43230504',
            accountId: JOINT.id,
            label: 'Returned lamp',
            amount: euros('1200.00'),
            lines: [line(HOME.id, '1200.00')],
          }),
          transaction({ label: 'Rent', date: '2026-12-01', isFixed: true }),
          opening(),
          transaction({
            id: '01a28e7a-fabf-772f-92bb-ad9e43230505',
            date: '2025-12-31',
            label: 'Mistake',
            voidedAt: ARCHIVED_AT,
          }),
        ]),
    });

    expect(days()).toEqual([
      [
        'Monday, December 28',
        'Supermarket | Groceries, Home · Everyday | -€80.00',
        'Returned lamp | Home · Joint | +€1,200.00',
      ],
      [
        'Tuesday, December 1',
        'RentFixed | Groceries · Everyday | -€45.90',
        // A balance, and not money that comes in.
        'Opening balance | Everyday | €1,000.00',
      ],
      // The year, when it is not this one.
      ['Wednesday, December 31, 2025', 'MistakeVoided | Groceries · Everyday | -€45.90'],
    ]);
  });

  it('has a colour for the money that comes in or goes out, and for nothing else', async () => {
    await openPage({
      [READ_OPERATIONS]: () =>
        operationsAnswer([
          { ...numbered(1), amount: euros('-45.90') },
          { ...numbered(2), amount: euros('45.90') },
          { ...numbered(3), voidedAt: ARCHIVED_AT },
          opening(),
        ]),
    });

    const colours = ['-€45.90', '+€45.90', '€1,000.00'].map((amount) =>
      screen
        .getAllByText(amount)
        .map(({ className }) => /text-(income|expense)/.exec(className)?.[1]),
    );
    expect(colours).toEqual([['expense', undefined], ['income'], [undefined]]);
  });

  it('shows the note of an operation behind a badge', async () => {
    await openPage({
      [READ_OPERATIONS]: () =>
        operationsAnswer([{ ...numbered(1), note: 'Until June\nThen by card' }, numbered(2)]),
    });
    expect(screen.queryByText(/Until June/)).toBeNull();
    expect(screen.getAllByText('Note')).toHaveLength(1);

    press('Note of “Operation 1”');

    expect((await screen.findByRole('dialog')).textContent).toBe('Until June\nThen by card');
    typeKey('Escape');
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
  });

  it('shows a note under the mouse too', async () => {
    await openPage({
      [READ_OPERATIONS]: () => operationsAnswer([{ ...numbered(1), note: 'Until June' }]),
    });

    const badge = screen.getByRole('button', { name: 'Note of “Operation 1”' });
    fireEvent.mouseEnter(badge);
    fireEvent.mouseMove(badge);

    expect(await screen.findByText('Until June')).toBeDefined();
  });

  it('is in French too', async () => {
    await openPage();

    await i18next.changeLanguage('fr');

    await heading('Opérations');
    expect(days()).toEqual([
      ['lundi 28 décembre', 'Market | Groceries · Everyday | -45,90\u00a0€'],
      ['mardi 1 décembre', 'Solde de départ | Everyday | 1\u202f000,00\u00a0€'],
    ]);
  });

  it('leads to the accounts when there is none', async () => {
    const { currentPath } = await openPage({ [READ_OPERATIONS]: () => operationsAnswer([]) });
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull();

    fireEvent.click(screen.getByRole('link', { name: 'Go to the accounts' }));

    await heading('Accounts');
    expect(currentPath()).toBe(`/workspaces/${WORKSPACE.id}/accounts`);
  });

  describe('pages', () => {
    it('come one after the other, without losing the place of the keyboard', async () => {
      await openPage({
        [READ_OPERATIONS]: () => operationsAnswer([numbered(1), numbered(2)], 'second'),
        // Someone has moved the operation 2 to an older day in the meantime.
        [reading('cursor=second')]: () => operationsAnswer([numbered(3), numbered(2)], 'third'),
        [reading('cursor=third')]: () => operationsAnswer([numbered(4)]),
      });
      const more = screen.getByRole('button', { name: 'Show more' });
      more.focus();

      press('Show more');

      await shows('Operation 1', 'Operation 2', 'Operation 3');
      expect(document.activeElement).toBe(more);

      press('Show more');

      await shows('Operation 1', 'Operation 2', 'Operation 3', 'Operation 4');
      expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull();
      expect(document.activeElement?.closest('li')?.textContent).toContain('Operation 4');
    });

    it('are asked for again after a failure, below the ones that were read', async () => {
      const { answers } = await openPage({
        [READ_OPERATIONS]: () => operationsAnswer([numbered(1)], 'second'),
        [reading('cursor=second')]: () => problemResponse(400, 'VALIDATION_FAILED'),
      });

      press('Show more');

      expect(await alertText()).toBe('Some of the information entered is not valid.');
      await shows('Operation 1');
      answers[reading('cursor=second')] = () => operationsAnswer([numbered(2)]);
      press('Show more');
      await shows('Operation 1', 'Operation 2');
      expect(screen.queryByRole('alert')).toBeNull();
    });
  });

  describe('search', () => {
    it('is sent once the typing stops, and stays out of the address', async () => {
      const answer = Promise.withResolvers<Response>();
      const { fetchMock, currentSearch } = await openPage({
        [reading('search=corner+shop')]: () => answer.promise,
      });
      const before = fetchMock.mock.calls.length;

      type('Search', 'corner');
      type('Search', ' corner shop ');

      await waitFor(() => {
        expect(fetchMock.mock.calls).toHaveLength(before + 1);
      });
      // The former list stays until the new one is there.
      expect(labels()).toHaveLength(2);
      answer.resolve(operationsAnswer([numbered(7)]));
      await shows('Operation 7');
      expect(fetchMock.mock.calls).toHaveLength(before + 1);
      expect(currentSearch()).toBe('');

      type('Search', '  ');
      await shows('Market', 'Opening balance');
    });

    it('is erased by a cross, which gives the keyboard back to the field', async () => {
      await openPage({ [reading('search=shop')]: () => operationsAnswer([numbered(7)]) });
      expect(screen.queryByRole('button', { name: 'Clear the search' })).toBeNull();
      type('Search', 'shop');
      await shows('Operation 7');
      screen.getByRole('button', { name: 'Clear the search' }).focus();

      press('Clear the search');

      expect(field('Search').value).toBe('');
      expect(document.activeElement).toBe(field('Search'));
      expect(screen.queryByRole('button', { name: 'Clear the search' })).toBeNull();
      await shows('Market', 'Opening balance');
    });

    it('says that nothing was found', async () => {
      await openPage({ [reading('search=zzz')]: () => operationsAnswer([]) });

      type('Search', 'zzz');

      expect(await screen.findByText('No operation matches.')).toBeDefined();
      expect(screen.queryByRole('link', { name: 'Go to the accounts' })).toBeNull();
    });

    it('is asked for again after a failure', async () => {
      const { answers } = await openPage({
        [reading('search=shop')]: () => problemResponse(400, 'VALIDATION_FAILED'),
      });
      type('Search', 'shop');
      await alertText();
      // Not the list of another search.
      expect(labels()).toEqual([]);
      answers[reading('search=shop')] = () => operationsAnswer([numbered(7)]);

      press('Try again');

      await shows('Operation 7');
      expect(screen.queryByRole('alert')).toBeNull();
    });
  });

  describe('filters', () => {
    it('are read in the address, and told by the button', async () => {
      const query = `accountId=${JOINT.id}&from=2026-11-01&to=2026-11-30&voided=true`;
      await openPage(
        { [reading(query)]: () => operationsAnswer([numbered(1)]) },
        `?${query}&categoryId=nonsense`,
      );
      await shows('Operation 1');

      press('Filters (3)');

      expect(field('Account').textContent).toBe('Joint');
      expect(field('Category').value).toBe('All categories');
      expect(field('Period').textContent).toBe('Last month');
      expect(field('Show the voided operations too').checked).toBe(true);
      expect(
        within(screen.getByRole('navigation')).getByRole('link', { current: 'page' }).textContent,
      ).toBe('Operations');
    });

    it('apply at once, then going back undoes the last one', async () => {
      const { router, currentSearch } = await openPage({
        [reading(`accountId=${JOINT.id}`)]: () =>
          operationsAnswer([{ ...numbered(1), balanceAfter: euros('954.10') }]),
        [reading(`accountId=${JOINT.id}&categoryId=${HOME.id}`)]: () =>
          operationsAnswer([numbered(2)]),
      });
      press('Filters');

      choose('Account', 'Joint');

      await shows('Operation 1');
      // The name of the account would be the same on every line, but its balance is there.
      expect(days()).toEqual([
        ['Monday, December 28', 'Operation 1 | Groceries | -€45.90 | Balance after: €954.10'],
      ]);
      expect(currentSearch()).toBe(`?accountId=${JOINT.id}`);

      type('Category', 'hom');
      typeKey('Enter');
      await shows('Operation 2');

      router.history.back();
      await shows('Operation 1');
      expect(field('Category').value).toBe('All categories');
    });

    it('know the day when they open, on a page that is open since the month before', async () => {
      const { currentSearch } = await openPage({
        [reading('from=2027-01-01&to=2027-01-31')]: () => operationsAnswer([]),
      });
      vi.setSystemTime(new Date('2027-01-01T12:00:00Z'));
      press('Filters');

      choose('Period', 'This month');

      await waitFor(() => {
        expect(currentSearch()).toBe('?from=2027-01-01&to=2027-01-31');
      });
    });

    it('have the archived accounts and categories last, since they still have operations', async () => {
      await openPage({
        [READ_ACCOUNTS]: () => accountsAnswer(account({ archivedAt: ARCHIVED_AT }), JOINT),
      });
      press('Filters');
      const options = () => screen.getAllByRole('option').map(({ textContent }) => textContent);

      fireEvent.click(field('Account'));
      expect(options()).toEqual(['All accounts', 'Joint', 'Everyday (archived)']);
      typeKey('Escape');
      await waitFor(() => {
        expect(screen.queryByRole('option')).toBeNull();
      });
      type('Category', 'o');
      expect(options()).toEqual(['Old (archived)']);
    });

    it('have the periods, and the days that one types', async () => {
      const { currentSearch } = await openPage({
        [reading('from=2026-11-01&to=2026-11-30')]: () => operationsAnswer([numbered(1)]),
        [reading('from=2026-11-15&to=2026-11-30')]: () => operationsAnswer([numbered(2)]),
        [reading('from=2026-12-05')]: () => operationsAnswer([numbered(3)]),
        [reading('from=2026-12-05&to=2026-12-20')]: () => operationsAnswer([numbered(4)]),
        [reading('to=2026-12-01')]: () => operationsAnswer([numbered(5)]),
      });
      press('Filters');
      expect(screen.queryByLabelText('From')).toBeNull();

      choose('Period', 'Last month');
      await shows('Operation 1');
      expect(screen.queryByLabelText('From')).toBeNull();

      // They start with the days that were there.
      choose('Period', 'Chosen dates');
      expect([field('From').value, field('To').value]).toEqual(['11/01/2026', '11/30/2026']);
      type('From', '11/15');
      typeKey('Enter');
      await shows('Operation 2');

      // It begins after its end, which is given up.
      type('From', '12/5');
      fireEvent.blur(field('From'));
      await shows('Operation 3');
      expect(field('To').value).toBe('');
      expect(currentSearch()).toBe('?from=2026-12-05');

      type('To', '12/20');
      fireEvent.blur(field('To'));
      await shows('Operation 4');

      type('To', '12/1');
      fireEvent.blur(field('To'));
      await shows('Operation 5');
      expect(field('From').value).toBe('');
      expect(currentSearch()).toBe('?to=2026-12-01');
      // Not "All dates" for a moment: the fields would leave under the user.
      type('To', '');
      fireEvent.blur(field('To'));
      await shows('Market', 'Opening balance');
      expect(field('To').value).toBe('');
    });

    it('start the chosen dates with this month, to this day', async () => {
      await openPage({
        [reading('from=2026-12-01&to=2026-12-31')]: () => operationsAnswer([numbered(1)]),
        [reading('from=2026-12-01&to=2026-12-30')]: () => operationsAnswer([numbered(2)]),
      });
      press('Filters');

      choose('Period', 'Chosen dates');
      await shows('Operation 2');
      expect([field('From').value, field('To').value]).toEqual(['12/01/2026', '12/30/2026']);

      choose('Period', 'This month');
      await shows('Operation 1');
      choose('Period', 'Chosen dates');
      await shows('Operation 2');
    });

    it('show the voided operations, and are all cleared at once', async () => {
      const { currentSearch } = await openPage({
        [reading('voided=true')]: () => operationsAnswer([numbered(1)]),
        [reading('from=2026-12-01&to=2026-12-30&voided=true')]: () =>
          operationsAnswer([numbered(2)]),
      });
      press('Filters');
      const clear = screen.getByRole('button', { name: 'Clear the filters' });
      expect(clear.getAttribute('aria-disabled')).toBe('true');

      fireEvent.click(field('Show the voided operations too'));
      await shows('Operation 1');
      choose('Period', 'Chosen dates');
      await shows('Operation 2');

      press('Clear the filters');

      await shows('Market', 'Opening balance');
      expect(currentSearch()).toBe('');
      expect(field('Period').textContent).toBe('All dates');
      expect(field('Show the voided operations too').checked).toBe(false);
    });
  });
});
