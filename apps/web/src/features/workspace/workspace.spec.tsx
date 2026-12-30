import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import i18next from 'i18next';
import { describe, expect, it, vi } from 'vitest';

import { ledger, READ_ACCOUNTS, READ_WORKSPACE } from '../../test/ledger';
import { mockApi } from '../../test/mock-api';
import { problemResponse } from '../../test/problem-response';
import { renderApp } from '../../test/render-app';
import { alertText, descriptionOf, field, heading, press, type, typeKey } from '../../test/screen';
import { done, noSession, signedIn, signedInWithWorkspace, WORKSPACE } from '../../test/session';

const ME = 'GET /api/v1/me';
const CREATE = 'POST /api/v1/workspaces';
const ACCOUNTS = `/workspaces/${WORKSPACE.id}/accounts`;

const created = () => Response.json(WORKSPACE, { status: 201 });

async function openCreation() {
  const app = renderApp('/');
  await heading('Create your workspace');
  return app;
}

describe('workspace creation page (ADR 0036)', () => {
  it('creates the workspace of whoever has none, then opens it', async () => {
    const { answers, sentTo } = mockApi({ [ME]: signedIn, [CREATE]: created, ...ledger });
    const { currentPath, router } = await openCreation();
    expect(currentPath()).toBe('/workspaces/new');
    answers[ME] = signedInWithWorkspace;
    type('Name', 'Household');
    type('Time zone', 'tokyo');
    typeKey('Enter');

    press('Create my workspace');

    const title = await heading('Accounts');
    expect(document.activeElement).toBe(title);
    expect(currentPath()).toBe(ACCOUNTS);
    expect(sentTo(CREATE)).toEqual([{ name: 'Household', timezone: 'Asia/Tokyo', language: 'en' }]);
    // Going back does not lead to the form again.
    expect(router.history.length).toBe(1);
  });

  it('starts with the time zone of the browser, and says what it is for', async () => {
    mockApi({ [ME]: signedIn });
    const options = new Intl.DateTimeFormat().resolvedOptions();
    vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({
      ...options,
      timeZone: 'America/New_York',
    });

    await openCreation();

    // In summer, its clocks are one hour closer.
    expect(field('Time zone').value).toMatch(/^America\/New_York \(UTC-[45]\)$/);
    expect(descriptionOf('Time zone')).toBe(
      'Choose the one of the place where you live: it tells when your days start and end.',
    );
  });

  it('asks for the default categories in the language of the interface', async () => {
    const { answers, sentTo } = mockApi({ [ME]: signedIn, [CREATE]: created, ...ledger });
    await openCreation();
    answers[ME] = signedInWithWorkspace;
    type('Name', 'Household');

    await i18next.changeLanguage('fr');
    fireEvent.click(await screen.findByRole('button', { name: 'Créer mon espace de travail' }));

    await heading('Comptes');
    expect(sentTo(CREATE)).toMatchObject([{ language: 'fr' }]);
  });

  it('opens the workspace that exists already: the first answer may have been lost', async () => {
    const { answers } = mockApi({
      [ME]: signedIn,
      [CREATE]: () => problemResponse(409, 'WORKSPACE_ALREADY_EXISTS'),
      ...ledger,
    });
    const { currentPath } = await openCreation();
    answers[ME] = signedInWithWorkspace;
    type('Name', 'Another one');

    press('Create my workspace');

    expect(await heading('Accounts')).toBeDefined();
    expect(currentPath()).toBe(ACCOUNTS);
  });

  it('stays on the form after any other refusal, and shows the field to correct', async () => {
    const errors = [{ path: ['timezone'], code: 'custom' as const }];
    const { sentTo } = mockApi({
      [ME]: signedIn,
      [CREATE]: () => problemResponse(400, 'VALIDATION_FAILED', { errors }),
    });
    const { currentPath } = await openCreation();
    type('Name', 'Household');

    press('Create my workspace');

    expect(await alertText()).toBe('Some of the information entered is not valid.');
    await waitFor(() => {
      expect(document.activeElement).toBe(field('Time zone'));
    });
    expect(field('Time zone').getAttribute('aria-invalid')).toBe('true');
    expect(field('Name').value).toBe('Household');
    expect(currentPath()).toBe('/workspaces/new');
    expect(sentTo(ME)).toHaveLength(1);
  });

  it('refuses a name made of spaces without calling the API', async () => {
    const { sentTo } = mockApi({ [ME]: signedIn, [CREATE]: created });
    await openCreation();
    type('Name', '   ');

    press('Create my workspace');

    await alertText();
    expect(descriptionOf('Name')).toBe('Enter a name of 1 to 100 characters.');
    expect(sentTo(CREATE)).toEqual([]);
  });

  it('is only for a user without a workspace', async () => {
    mockApi({ [ME]: signedInWithWorkspace, ...ledger });

    const { currentPath } = renderApp('/workspaces/new');

    expect(await heading('Accounts')).toBeDefined();
    expect(currentPath()).toBe(ACCOUNTS);
  });
});

describe('pages of a workspace (ADR 0043)', () => {
  it('start with the accounts, from "/"', async () => {
    mockApi({ [ME]: signedInWithWorkspace, ...ledger });

    const { currentPath, router } = renderApp('/');

    expect(await heading('Accounts')).toBeDefined();
    expect(currentPath()).toBe(ACCOUNTS);
    expect(router.history.length).toBe(1);
    expect(document.title).toBe('Accounts – Portolens');
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeDefined();
  });

  it('are in a menu, which has the name of the workspace and tells the current page', async () => {
    mockApi({ [ME]: signedInWithWorkspace, ...ledger });
    const { currentPath } = renderApp(ACCOUNTS);
    await heading('Accounts');
    const currentLink = () =>
      within(screen.getByRole('navigation', { name: 'Household' })).getByRole('link', {
        current: 'page',
      }).textContent;
    expect(currentLink()).toBe('Accounts');

    fireEvent.click(screen.getByRole('link', { name: 'Categories' }));

    const title = await heading('Categories');
    expect(document.activeElement).toBe(title);
    expect(currentPath()).toBe(`/workspaces/${WORKSPACE.id}/categories`);
    expect(currentLink()).toBe('Categories');
  });

  it('have the settings folded on a phone, until they are asked for', async () => {
    mockApi({ [ME]: signedInWithWorkspace, ...ledger });
    renderApp(ACCOUNTS);
    await heading('Accounts');
    const button = screen.getByRole('button', { name: 'Settings' });
    const settings = document.getElementById(button.getAttribute('aria-controls') ?? '');
    const isFolded = () => {
      // jsdom reads no style: the class is what hides them, on a narrow window only.
      expect(settings?.classList.contains('hidden')).toBe(
        button.getAttribute('aria-expanded') === 'false',
      );
      return button.getAttribute('aria-expanded') === 'false';
    };
    expect(settings?.contains(field('Language'))).toBe(true);
    expect(settings?.contains(screen.getByRole('button', { name: 'Sign out' }))).toBe(true);
    expect(isFolded()).toBe(true);

    press('Settings');
    expect(isFolded()).toBe(false);

    fireEvent.click(screen.getByRole('link', { name: 'Categories' }));
    await heading('Categories');
    expect(isFolded()).toBe(true);
  });

  it('are the only ones with the menu', async () => {
    mockApi({ [ME]: signedIn });
    await openCreation();

    expect(screen.queryByRole('navigation')).toBeNull();
    expect(screen.getByRole('main').contains(field('Name'))).toBe(true);
    // Whoever has no workspace yet can leave, and choose the language.
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeDefined();
    expect(field('Language')).toBeDefined();
  });

  it('are not found when the API does not know the workspace', async () => {
    const { sentTo } = mockApi({
      [ME]: signedInWithWorkspace,
      ...ledger,
      [READ_WORKSPACE]: () => problemResponse(404, 'NOT_FOUND'),
    });

    renderApp(ACCOUNTS);

    expect(await heading('Page not found')).toBeDefined();
    expect(sentTo(READ_ACCOUNTS)).toEqual([]);
  });

  it.each(['..%2Fme', 'household', '%2E%2E'])(
    'never call the API with what is not an identifier (%s)',
    async (id) => {
      const { fetchMock } = mockApi({ [ME]: signedInWithWorkspace });

      renderApp(`/workspaces/${id}/accounts`);

      expect(await heading('Page not found')).toBeDefined();
      expect(fetchMock.mock.calls.map(([path]) => path)).toEqual(['/api/v1/me']);
    },
  );

  it.each([READ_WORKSPACE, READ_ACCOUNTS])(
    'lead to the sign-in page when the session has just ended (%s)',
    async (endpoint) => {
      const { answers } = mockApi({ [ME]: signedInWithWorkspace, ...ledger });
      answers[endpoint] = () => {
        answers[ME] = noSession;
        return noSession();
      };

      const { queryClient } = renderApp(ACCOUNTS);

      expect(await heading('Sign in')).toBeDefined();
      expect(queryClient.getQueryCache().getAll()).toEqual([]);
    },
  );

  it('leave no amount in memory after a sign-out', async () => {
    const { answers } = mockApi({
      [ME]: signedInWithWorkspace,
      ...ledger,
      'POST /api/v1/auth/sign-out': () => {
        answers[ME] = noSession;
        answers[READ_ACCOUNTS] = noSession;
        return done();
      },
    });
    const { queryClient, router } = renderApp(ACCOUNTS);
    await heading('Accounts');
    // The router keeps for a while what the loaders of the pages have returned.
    expect(router.state.matches.filter(({ loaderData }) => loaderData !== undefined)).toEqual([]);

    press('Sign out');

    await heading('Sign in');
    expect(queryClient.getQueryCache().getAll()).toEqual([]);
  });
});
