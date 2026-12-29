import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { categoriesAnswer, category, ledger, READ_CATEGORIES } from '../../test/ledger';
import { mockApi } from '../../test/mock-api';
import { renderApp } from '../../test/render-app';
import { heading } from '../../test/screen';
import { signedInWithWorkspace, WORKSPACE } from '../../test/session';

async function openCategories(...categories: ReturnType<typeof category>[]) {
  mockApi({
    'GET /api/v1/me': signedInWithWorkspace,
    ...ledger,
    [READ_CATEGORIES]: () => categoriesAnswer(...categories),
  });
  renderApp(`/workspaces/${WORKSPACE.id}/categories`);
  await heading('Categories');
}

const itemsOf = (container: HTMLElement) =>
  within(container)
    .queryAllByRole('listitem', { hidden: true })
    .map((item) => item.querySelector('span')?.textContent);

const sectionOf = (title: string) => {
  const section = screen.getByRole('heading', { level: 2, name: title }).closest('section');
  return section ?? expect.fail(`No section around "${title}".`);
};

describe('categories page (ADR 0043)', () => {
  it('shows the expenses, then the income', async () => {
    await openCategories(
      category({ id: '01a28e7a-fabf-772f-92bb-ad9e43230401', name: 'Groceries' }),
      category({ id: '01a28e7a-fabf-772f-92bb-ad9e43230402', name: 'Rent' }),
      category({ id: '01a28e7a-fabf-772f-92bb-ad9e43230403', name: 'Salary', kind: 'INCOME' }),
    );

    const titles = screen.getAllByRole('heading', { level: 2 });
    expect(titles.map(({ textContent }) => textContent)).toEqual(['Expenses', 'Income']);
    expect(itemsOf(sectionOf('Expenses'))).toEqual(['Groceries', 'Rent']);
    expect(itemsOf(sectionOf('Income'))).toEqual(['Salary']);
    expect(screen.queryByRole('group')).toBeNull();
  });

  it('folds the archived categories, with their number and their kind', async () => {
    await openCategories(category({ name: 'Old', archivedAt: '2026-12-20T10:00:00.000Z' }));

    expect(sectionOf('Expenses').textContent).toContain('No category.');
    const archived = screen.getByRole<HTMLDetailsElement>('group');
    expect(archived.open).toBe(false);
    expect(screen.getByText('Archived categories (1)')).toBeDefined();
    expect(itemsOf(archived)).toEqual(['OldExpenses']);
  });
});
