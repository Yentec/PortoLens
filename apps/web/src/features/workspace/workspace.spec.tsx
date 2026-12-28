import { fireEvent, screen, waitFor } from '@testing-library/react';
import i18next from 'i18next';
import { describe, expect, it, vi } from 'vitest';

import { mockApi } from '../../test/mock-api';
import { problemResponse } from '../../test/problem-response';
import { renderApp } from '../../test/render-app';
import { alertText, descriptionOf, field, heading, press, type } from '../../test/screen';
import { noSession, signedIn, signedInWithWorkspace, WORKSPACE } from '../../test/session';

const ME = 'GET /api/v1/me';
const CREATE = 'POST /api/v1/workspaces';
const READ = `GET /api/v1/workspaces/${WORKSPACE.id}` as const;
const HOME = `/workspaces/${WORKSPACE.id}`;

const created = () => Response.json(WORKSPACE, { status: 201 });
const found = () => Response.json(WORKSPACE);

async function openCreation() {
  const app = renderApp('/');
  await heading('Create your workspace');
  return app;
}

describe('workspace creation page (ADR 0036)', () => {
  it('creates the workspace of whoever has none, then opens it', async () => {
    const { answers, sentTo } = mockApi({ [ME]: signedIn, [CREATE]: created, [READ]: found });
    const { currentPath, router } = await openCreation();
    expect(currentPath()).toBe('/workspaces/new');
    answers[ME] = signedInWithWorkspace;
    type('Name', 'Household');
    type('Time zone', 'Asia/Tokyo');

    press('Create my workspace');

    const title = await heading('Household');
    expect(document.activeElement).toBe(title);
    expect(currentPath()).toBe(HOME);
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

    expect(field('Time zone').value).toBe('America/New_York');
    expect(descriptionOf('Time zone')).toBe(
      'Choose the one of the place where you live: it tells when your days start and end.',
    );
  });

  it('asks for the default categories in the language of the interface', async () => {
    const { answers, sentTo } = mockApi({ [ME]: signedIn, [CREATE]: created, [READ]: found });
    await openCreation();
    answers[ME] = signedInWithWorkspace;
    type('Name', 'Household');

    await i18next.changeLanguage('fr');
    fireEvent.click(await screen.findByRole('button', { name: 'Créer mon espace de travail' }));

    await heading('Household');
    expect(sentTo(CREATE)).toMatchObject([{ language: 'fr' }]);
  });

  it('opens the workspace that exists already: the first answer may have been lost', async () => {
    const { answers } = mockApi({
      [ME]: signedIn,
      [CREATE]: () => problemResponse(409, 'WORKSPACE_ALREADY_EXISTS'),
      [READ]: found,
    });
    const { currentPath } = await openCreation();
    answers[ME] = signedInWithWorkspace;
    type('Name', 'Another one');

    press('Create my workspace');

    expect(await heading('Household')).toBeDefined();
    expect(currentPath()).toBe(HOME);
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
    mockApi({ [ME]: signedInWithWorkspace, [READ]: found });

    const { currentPath } = renderApp('/workspaces/new');

    expect(await heading('Household')).toBeDefined();
    expect(currentPath()).toBe(HOME);
  });
});

describe('workspace home page (ADR 0036)', () => {
  it('opens from "/", with the way out', async () => {
    mockApi({ [ME]: signedInWithWorkspace, [READ]: found });

    const { currentPath, router } = renderApp('/');

    expect(await heading('Household')).toBeDefined();
    expect(currentPath()).toBe(HOME);
    expect(router.history.length).toBe(1);
    expect(document.title).toBe('Household – Portolens');
    expect(screen.getByText('Europe/Paris')).toBeDefined();
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeDefined();
  });

  it('is not found when the API does not know the workspace', async () => {
    mockApi({ [ME]: signedInWithWorkspace, [READ]: () => problemResponse(404, 'NOT_FOUND') });

    renderApp(HOME);

    expect(await heading('Page not found')).toBeDefined();
  });

  it.each(['..%2Fme', 'household', '%2E%2E'])(
    'never calls the API with what is not an identifier (%s)',
    async (id) => {
      const { fetchMock } = mockApi({ [ME]: signedInWithWorkspace });

      renderApp(`/workspaces/${id}`);

      expect(await heading('Page not found')).toBeDefined();
      expect(fetchMock.mock.calls.map(([path]) => path)).toEqual(['/api/v1/me']);
    },
  );

  it('leads to the sign-in page when the session has just ended', async () => {
    const { answers } = mockApi({ [ME]: signedInWithWorkspace });
    answers[READ] = () => {
      answers[ME] = noSession;
      return noSession();
    };

    const { queryClient } = renderApp(HOME);

    expect(await heading('Sign in')).toBeDefined();
    expect(queryClient.getQueryCache().getAll()).toEqual([]);
  });
});
