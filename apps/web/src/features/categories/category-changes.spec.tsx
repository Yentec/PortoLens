import type { CategoryResponse } from '@portolens/contracts';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { accessibilityProblems } from '../../test/accessibility';
import { categoriesAnswer, category, ledger, READ_CATEGORIES } from '../../test/ledger';
import { mockApi } from '../../test/mock-api';
import { problemResponse } from '../../test/problem-response';
import { renderApp } from '../../test/render-app';
import {
  alertText,
  choose,
  chooseAction,
  field,
  heading,
  press,
  pressOutside,
  type,
} from '../../test/screen';
import { signedInWithWorkspace, WORKSPACE } from '../../test/session';

const PATH = `/api/v1/workspaces/${WORKSPACE.id}/categories` as const;
const CREATE = `POST ${PATH}` as const;
const GROCERIES = category({ version: 3 });
const CHANGE = `PUT ${PATH}/${GROCERIES.id}` as const;
const ARCHIVE = `POST ${PATH}/${GROCERIES.id}/archive` as const;
const UNARCHIVE = `POST ${PATH}/${GROCERIES.id}/unarchive` as const;
const ARCHIVED = { ...GROCERIES, archivedAt: '2026-12-29T10:00:00.000Z', version: 4 };

/** Opens the page. `store` changes what the API has from then on. */
async function openPage(...items: CategoryResponse[]) {
  let stored = items;
  const api = mockApi({
    'GET /api/v1/me': signedInWithWorkspace,
    ...ledger,
    [READ_CATEGORIES]: () => categoriesAnswer(...stored),
  });
  const { queryClient } = renderApp(`/workspaces/${WORKSPACE.id}/categories`);
  await heading('Categories');
  return {
    ...api,
    store: (...newItems: CategoryResponse[]) => {
      stored = newItems;
    },
    /** What coming back to the tab does. */
    readAgain: () => {
      void queryClient.invalidateQueries();
    },
  };
}

const dialog = () => screen.queryByRole('dialog');
const outcome = (text: string) =>
  waitFor(() => {
    const status = screen.getByRole('status');
    expect(status.textContent).toBe(text);
    return status;
  });
const namesIn = (title: string) => {
  // Hidden: also behind a dialog.
  const section = screen
    .getByRole('heading', {
      level: 2,
      name: title,
      hidden: true,
    })
    .closest('section');
  return within(section ?? expect.fail())
    .queryAllByRole('listitem', { hidden: true })
    .map((item) => item.querySelector('span')?.textContent);
};

describe('changes of the categories (ADR 0043)', () => {
  it('adds one, then gives the focus back for the next one', async () => {
    const { answers, sentTo, store, versionsSentTo } = await openPage();
    const salary = category({ name: 'Salary', kind: 'INCOME' });
    answers[CREATE] = () => {
      store(salary);
      return Response.json(salary, { status: 201 });
    };
    const button = screen.getByRole('button', { name: 'Add a category' });
    button.focus();
    press('Add a category');
    expect(screen.getByRole('dialog', { name: 'Add a category' })).toBeDefined();
    await waitFor(() => {
      expect(document.activeElement).toBe(field('Name'));
    });
    expect(field('Kind').textContent).toBe('Expenses');
    expect(await accessibilityProblems()).toEqual([]);

    type('Name', ' Salary ');
    choose('Kind', 'Income');
    press('Save');

    await outcome('“Salary” has been added.');
    expect(sentTo(CREATE)).toEqual([{ name: 'Salary', kind: 'INCOME' }]);
    expect(versionsSentTo(CREATE)).toEqual([null]);
    expect(dialog()).toBeNull();
    expect(namesIn('Income')).toEqual(['Salary']);
    expect(document.activeElement).toBe(button);
  });

  it('keeps what was typed when the name is taken', async () => {
    const { answers } = await openPage(GROCERIES);
    answers[CREATE] = () => problemResponse(409, 'CATEGORY_NAME_TAKEN');
    press('Add a category');
    type('Name', 'groceries');

    press('Save');

    expect(await alertText()).toBe('Another category already has this name.');
    expect(field('Name').value).toBe('groceries');
  });

  it('says what to correct without calling the API', async () => {
    const { sentTo } = await openPage();
    press('Add a category');

    press('Save');

    expect(await alertText()).toBe('Some of the information entered is not valid.');
    expect(screen.getByText('Enter a name of 1 to 100 characters.')).toBeDefined();
    expect(sentTo(CREATE)).toEqual([]);
  });

  it('changes one, with the version that is on the screen', async () => {
    const { answers, sentTo, store, versionsSentTo } = await openPage(GROCERIES);
    const food = { ...GROCERIES, name: 'Food', version: 4 };
    answers[CHANGE] = () => {
      store(food);
      return Response.json(food);
    };
    chooseAction('Actions for Groceries', 'Change');
    expect(field('Name').value).toBe('Groceries');
    expect(field('Kind').textContent).toBe('Expenses');

    type('Name', 'Food');
    press('Save');

    await outcome('“Food” has been saved.');
    expect(sentTo(CHANGE)).toEqual([{ name: 'Food', kind: 'EXPENSE' }]);
    expect(versionsSentTo(CHANGE)).toEqual(['"3"']);
    expect(namesIn('Expenses')).toEqual(['Food']);
    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Actions for Food' }));
    });
  });

  it('gives the focus to the message when a new kind moves the category', async () => {
    const { answers, store } = await openPage(GROCERIES);
    const income = { ...GROCERIES, kind: 'INCOME' as const, version: 4 };
    answers[CHANGE] = () => {
      store(income);
      return Response.json(income);
    };
    chooseAction('Actions for Groceries', 'Change');

    choose('Kind', 'Income');
    press('Save');

    const message = await outcome('“Groceries” has been saved.');
    expect(namesIn('Income')).toEqual(['Groceries']);
    expect(document.activeElement).toBe(message);
  });

  it('keeps what was typed after a conflict, and shows the current state', async () => {
    // Base UI complains about a list whose first value changes while it is open.
    const error = vi.spyOn(console, 'error');
    const { answers, sentTo, store, versionsSentTo } = await openPage(GROCERIES);
    answers[CHANGE] = () => {
      store({ ...GROCERIES, name: 'Shopping', kind: 'INCOME', version: 4 });
      return problemResponse(412, 'CONCURRENT_MODIFICATION');
    };
    chooseAction('Actions for Groceries', 'Change');
    type('Name', 'Food');

    press('Save');

    expect(await alertText()).toBe(
      'This item has been changed in the meantime. Check its current state, then try again.',
    );
    expect(
      screen.getByText('It is now: Shopping – Income. Save again to replace it.'),
    ).toBeDefined();
    expect(field('Name').value).toBe('Food');
    expect(field('Kind').textContent).toBe('Expenses');
    expect(error).not.toHaveBeenCalled();

    const food = { ...GROCERIES, name: 'Food', version: 5 };
    answers[CHANGE] = () => {
      store(food);
      return Response.json(food);
    };
    press('Save');

    await outcome('“Food” has been saved.');
    expect(versionsSentTo(CHANGE)).toEqual(['"3"', '"4"']);
    expect(sentTo(CHANGE)).toHaveLength(2);
  });

  it('does not replace a change that arrives while the user types, before showing it', async () => {
    const { answers, readAgain, store, versionsSentTo } = await openPage(GROCERIES);
    answers[CHANGE] = () => problemResponse(412, 'CONCURRENT_MODIFICATION');
    chooseAction('Actions for Groceries', 'Change');
    store({ ...GROCERIES, name: 'Shopping', version: 4 });
    readAgain();
    await waitFor(() => {
      expect(namesIn('Expenses')).toEqual(['Shopping']);
    });
    expect(field('Name').value).toBe('Groceries');
    type('Name', 'Food');

    press('Save');

    expect(await alertText()).toContain('has been changed in the meantime');
    expect(versionsSentTo(CHANGE)).toEqual(['"3"']);
    expect(
      screen.getByText('It is now: Shopping – Expenses. Save again to replace it.'),
    ).toBeDefined();

    press('Save');

    await waitFor(() => {
      expect(versionsSentTo(CHANGE)).toEqual(['"3"', '"4"']);
    });
  });

  it.each([
    [
      'the button',
      () => {
        press('Cancel');
      },
    ],
    [
      'Escape',
      () => {
        fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
      },
    ],
    ['a press outside', pressOutside],
  ])('changes nothing when the dialog is left with %s', async (_label, leave) => {
    const { sentTo } = await openPage(GROCERIES);
    chooseAction('Actions for Groceries', 'Change');
    type('Name', 'Food');

    leave();

    await waitFor(() => {
      expect(dialog()).toBeNull();
    });
    expect(sentTo(CHANGE)).toEqual([]);
    chooseAction('Actions for Groceries', 'Change');
    expect(field('Name').value).toBe('Groceries');
  });

  it('archives one, which goes to the end of the page, then restores it', async () => {
    const { answers, sentTo, store, versionsSentTo } = await openPage(GROCERIES);
    answers[ARCHIVE] = () => {
      store(ARCHIVED);
      return Response.json(ARCHIVED);
    };
    chooseAction('Actions for Groceries', 'Archive');

    const message = await outcome('“Groceries” is archived.');
    expect(document.activeElement).toBe(message);
    expect(sentTo(ARCHIVE)).toEqual([{}]);
    expect(versionsSentTo(ARCHIVE)).toEqual(['"3"']);
    expect(namesIn('Expenses')).toEqual([]);

    const restored = { ...GROCERIES, version: 5 };
    answers[UNARCHIVE] = () => {
      store(restored);
      return Response.json(restored);
    };
    screen.getByRole<HTMLDetailsElement>('group').open = true;
    chooseAction('Actions for Groceries', 'Restore');

    await outcome('“Groceries” can be used again.');
    expect(versionsSentTo(UNARCHIVE)).toEqual(['"4"']);
    expect(namesIn('Expenses')).toEqual(['Groceries']);
  });

  it('says that one is archived even when its line has moved before the answer', async () => {
    const { answers, readAgain, sentTo, store } = await openPage(GROCERIES);
    const answer = Promise.withResolvers<Response>();
    answers[ARCHIVE] = () => answer.promise;
    chooseAction('Actions for Groceries', 'Archive');
    await waitFor(() => {
      expect(sentTo(ARCHIVE)).toHaveLength(1);
    });
    // Again, before the answer: `useApiPost` shares the one that is on its way.
    chooseAction('Actions for Groceries', 'Archive');
    expect(sentTo(ARCHIVE)).toHaveLength(1);
    store(ARCHIVED);
    readAgain();
    await waitFor(() => {
      expect(namesIn('Expenses')).toEqual([]);
    });

    answer.resolve(Response.json(ARCHIVED));

    await outcome('“Groceries” is archived.');
    expect(sentTo(ARCHIVE)).toHaveLength(1);
  });

  it('shows the current state when an archiving comes too late', async () => {
    const { answers, store, versionsSentTo } = await openPage(GROCERIES);
    answers[ARCHIVE] = () => {
      store({ ...GROCERIES, name: 'Food', version: 4 });
      return problemResponse(412, 'CONCURRENT_MODIFICATION');
    };

    chooseAction('Actions for Groceries', 'Archive');

    expect(await alertText()).toBe(
      'This item has been changed in the meantime. Check its current state, then try again.',
    );
    expect(namesIn('Expenses')).toEqual(['Food']);

    answers[ARCHIVE] = () => {
      store(ARCHIVED);
      return Response.json(ARCHIVED);
    };
    chooseAction('Actions for Food', 'Archive');
    await outcome('“Groceries” is archived.');
    expect(versionsSentTo(ARCHIVE)).toEqual(['"3"', '"4"']);
  });
});
