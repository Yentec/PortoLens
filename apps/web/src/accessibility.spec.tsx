import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { createApp } from './create-app';
import { accessibilityProblems } from './test/accessibility';
import { account, ledger, operationsAnswer, READ_OPERATIONS, transaction } from './test/ledger';
import { mockApi } from './test/mock-api';
import { renderApp } from './test/render-app';
import { field, heading, press, type, typeKey } from './test/screen';
import { noSession, signedIn, signedInWithWorkspace, WORKSPACE } from './test/session';

/** Every page of the application: its route, its heading, and an address that opens it. */
const PAGES = [
  { route: '/sign-in', title: 'Sign in', me: noSession },
  { route: '/sign-up', title: 'Create an account', me: noSession },
  { route: '/forgot-password', title: 'Forgotten password', me: noSession },
  {
    route: '/verify-email',
    path: '/verify-email#token=a-token',
    title: 'Confirm your address',
    me: noSession,
  },
  {
    route: '/reset-password',
    path: '/reset-password#token=a-token',
    title: 'Choose a new password',
    me: noSession,
  },
  { route: '/workspaces/new', title: 'Create your workspace', me: signedIn },
  {
    route: '/workspaces/$workspaceId/accounts',
    path: `/workspaces/${WORKSPACE.id}/accounts`,
    title: 'Accounts',
    me: signedInWithWorkspace,
  },
  {
    route: '/workspaces/$workspaceId/accounts/$accountId',
    path: `/workspaces/${WORKSPACE.id}/accounts/${account().id}`,
    title: 'Everyday',
    me: signedInWithWorkspace,
  },
  {
    route: '/workspaces/$workspaceId/operations',
    path: `/workspaces/${WORKSPACE.id}/operations`,
    title: 'Operations',
    me: signedInWithWorkspace,
  },
  {
    route: '/workspaces/$workspaceId/categories',
    path: `/workspaces/${WORKSPACE.id}/categories`,
    title: 'Categories',
    me: signedInWithWorkspace,
  },
];

describe('accessibility (ADR 0042)', () => {
  it.each(PAGES)('finds nothing wrong in $route', async ({ route, path = route, title, me }) => {
    mockApi({
      'GET /api/v1/me': me,
      ...ledger,
    });

    renderApp(path);
    await heading(title);

    expect(await accessibilityProblems()).toEqual([]);
  });

  it('finds nothing wrong in a form that was refused', async () => {
    mockApi({ 'GET /api/v1/me': noSession });
    renderApp('/sign-up');
    await heading('Create an account');

    press('Create my account');
    await screen.findByRole('alert');

    expect(await accessibilityProblems()).toEqual([]);
  });

  it('finds nothing wrong in an open menu', async () => {
    mockApi({ 'GET /api/v1/me': signedInWithWorkspace, ...ledger });
    renderApp(`/workspaces/${WORKSPACE.id}/categories`);
    await heading('Categories');

    press('Actions for Groceries');

    expect(screen.getAllByRole('menuitem')).toHaveLength(2);
    expect(await accessibilityProblems()).toEqual([]);
  });

  it('finds nothing wrong in an open list, nor in the calendar', async () => {
    mockApi({ 'GET /api/v1/me': signedInWithWorkspace, ...ledger });
    renderApp(`/workspaces/${WORKSPACE.id}/accounts`);
    await heading('Accounts');

    fireEvent.click(field('Theme'));
    expect(screen.getAllByRole('option')).toHaveLength(2);
    expect(await accessibilityProblems()).toEqual([]);
    // Closes it.
    fireEvent.click(field('Theme'));

    press('Add an account');
    press('Choose a date');
    await screen.findByRole('grid');
    expect(await accessibilityProblems()).toEqual([]);
  });

  it('finds nothing wrong in the filters of the operations', async () => {
    mockApi({ 'GET /api/v1/me': signedInWithWorkspace, ...ledger });
    renderApp(`/workspaces/${WORKSPACE.id}/operations`);
    await heading('Operations');

    press('Filters');

    expect(field('Period')).toBeDefined();
    expect(await accessibilityProblems()).toEqual([]);
  });

  it('finds nothing wrong in the entry of an operation, refused, then given up', async () => {
    mockApi({ 'GET /api/v1/me': signedInWithWorkspace, ...ledger });
    renderApp(`/workspaces/${WORKSPACE.id}/operations`);
    await heading('Operations');

    press('Add an operation');
    fireEvent.click(screen.getByText('Fixed charge, note'));
    type('Label', 'Market');
    press('Split between several categories');
    press('Save');
    await screen.findByRole('alert');
    expect(await accessibilityProblems()).toEqual([]);

    typeKey('Escape');
    await screen.findByRole('alertdialog');
    expect(await accessibilityProblems()).toEqual([]);
  });

  it('finds nothing wrong in a search, nor in the note of an operation', async () => {
    mockApi({
      'GET /api/v1/me': signedInWithWorkspace,
      ...ledger,
      [READ_OPERATIONS]: () => operationsAnswer([transaction({ note: 'Until June' })]),
    });
    renderApp(`/workspaces/${WORKSPACE.id}/operations`);
    await heading('Operations');

    type('Search', ' ');
    press('Note of “Market”');

    await screen.findByRole('dialog');
    expect(screen.getByRole('button', { name: 'Clear the search', hidden: true })).toBeDefined();
    expect(await accessibilityProblems()).toEqual([]);
  });

  it.each(['tokyo', 'zzz'])('finds nothing wrong in a list with a search (%s)', async (search) => {
    mockApi({ 'GET /api/v1/me': signedIn });
    renderApp('/workspaces/new');
    await heading('Create your workspace');

    type('Time zone', search);

    expect(field('Time zone').getAttribute('aria-expanded')).toBe('true');
    expect(await accessibilityProblems()).toEqual([]);
  });

  it('finds nothing wrong in the page of an unknown address', async () => {
    renderApp('/nowhere');
    await heading('Page not found');

    expect(await accessibilityProblems()).toEqual([]);
  });

  it('checks every page of the router', () => {
    const { router } = createApp();

    // These two only lead to another page.
    const redirections = ['/', '/workspaces/$workspaceId'];
    const routes = Object.keys(router.routesByPath).filter(
      (route) => !redirections.includes(route),
    );
    expect(PAGES.map(({ route }) => route).sort()).toEqual(routes.sort());
  });
});
