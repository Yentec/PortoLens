import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { apiFetch } from './api/api-fetch';
import { mockApi } from './test/mock-api';
import { problemResponse } from './test/problem-response';
import { renderApp } from './test/render-app';
import { noSession, signedIn } from './test/session';

const heading = (name: string, options?: { timeout: number }) =>
  screen.findByRole('heading', { level: 1, name }, options);

describe('application (ADR 0036)', () => {
  it('sends someone without a session to the sign-in page', async () => {
    mockApi({ 'GET /api/v1/me': noSession });

    const { currentPath, router } = renderApp('/');

    expect(await heading('Sign in')).toBeDefined();
    expect(currentPath()).toBe('/sign-in');
    // Going back does not lead to a page that sends here again.
    expect(router.history.length).toBe(1);
  });

  it('sends someone who has a session from the sign-in page to their home page', async () => {
    mockApi({ 'GET /api/v1/me': signedIn });

    const { currentPath, router } = renderApp('/sign-in');

    expect(await heading('Home')).toBeDefined();
    expect(currentPath()).toBe('/');
    expect(router.history.length).toBe(1);
  });

  it.each([
    ['nobody is signed in', noSession],
    ['the API is down', () => problemResponse(503, 'SERVICE_UNAVAILABLE')],
  ])('opens the sign-in page at once when %s', async (_label, answer) => {
    const { sentTo } = mockApi({ 'GET /api/v1/me': answer });

    const { currentPath } = renderApp('/sign-in');

    expect(await heading('Sign in')).toBeDefined();
    expect(currentPath()).toBe('/sign-in');
    expect(sentTo('GET /api/v1/me')).toHaveLength(1);
  });

  it('shows a private page once the API has said who is signed in', async () => {
    mockApi({ 'GET /api/v1/me': signedIn });

    const { currentPath } = renderApp('/');

    expect(await heading('Home')).toBeDefined();
    expect(screen.getByText('Signed in as user@example.test')).toBeDefined();
    expect(currentPath()).toBe('/');
  });

  it('tells which page is open to the browser tab and to screen readers', async () => {
    mockApi({ 'GET /api/v1/me': signedIn });

    renderApp('/');

    const title = await heading('Home');
    expect(document.activeElement).toBe(title);
    expect(document.title).toBe('Home – Portolens');
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'fr' } });
    expect(await heading('Accueil')).toBeDefined();
    expect(document.title).toBe('Accueil – Portolens');
  });

  it('shows an outage without signing the user out, and tries again on demand', async () => {
    vi.spyOn(console, 'error').mockReturnValue(undefined);
    const { answers } = mockApi({
      'GET /api/v1/me': () => problemResponse(503, 'SERVICE_UNAVAILABLE'),
    });

    const { currentPath } = renderApp('/');

    // The second attempt starts one second after the first one (ADR 0027).
    expect(await heading('This page could not be displayed', { timeout: 3_000 })).toBeDefined();
    expect(screen.getByRole('alert').textContent).toBe(
      'The service is temporarily unavailable. Please try again in a moment.',
    );
    expect(currentPath()).toBe('/');

    answers['GET /api/v1/me'] = signedIn;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await heading('Home')).toBeDefined();
  });

  it('reads again only when it may help (ADR 0027)', async () => {
    vi.spyOn(console, 'error').mockReturnValue(undefined);
    const { fetchMock } = mockApi({ 'GET /api/v1/me': () => Response.json({ user: null }) });

    renderApp('/');

    // Shown at once: a second attempt would only start one second later.
    expect(await heading('This page could not be displayed')).toBeDefined();
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it('says that a page does not exist', async () => {
    mockApi({ 'GET /api/v1/me': signedIn });

    renderApp('/label-SENTINEL');

    expect(await heading('Page not found')).toBeDefined();
    fireEvent.click(screen.getByRole('link', { name: 'Back to the home page' }));
    expect(await heading('Home')).toBeDefined();
  });

  describe('when a call fails while a page is open', () => {
    const PROBE = 'GET /api/probe';
    const schema = { parse: (value: unknown) => value };
    const read = () => apiFetch(schema, '/api/probe');

    async function openHome(probe: () => Response) {
      const { answers } = mockApi({ 'GET /api/v1/me': signedIn, [PROBE]: probe });
      const app = renderApp('/');
      await heading('Home');
      app.queryClient.setQueryData(['amounts'], 'SENTINEL');
      answers['GET /api/v1/me'] = noSession;
      return app;
    }

    it('forgets everything and asks to sign in when a read finds no session', async () => {
      const { currentPath, queryClient } = await openHome(noSession);

      await act(() => queryClient.prefetchQuery({ queryKey: ['probe'], queryFn: read }));

      expect(await heading('Sign in')).toBeDefined();
      expect(currentPath()).toBe('/sign-in');
      expect(queryClient.getQueryCache().getAll()).toEqual([]);
    });

    it('does the same when a write finds no session', async () => {
      const { queryClient } = await openHome(noSession);
      const mutation = queryClient.getMutationCache().build(queryClient, { mutationFn: read });

      await act(() => mutation.execute(undefined).catch(() => undefined));

      expect(await heading('Sign in')).toBeDefined();
      expect(queryClient.getQueryCache().getAll()).toEqual([]);
    });

    it('stays on the page after any other failure', async () => {
      const { currentPath, queryClient } = await openHome(() => problemResponse(404, 'NOT_FOUND'));

      await act(() => queryClient.prefetchQuery({ queryKey: ['probe'], queryFn: read }));

      expect(currentPath()).toBe('/');
      expect(queryClient.getQueryData(['amounts'])).toBe('SENTINEL');
    });

    it('notices behind the page that the session has ended, when the answer is old', async () => {
      const { queryClient, router } = await openHome(noSession);
      await queryClient.invalidateQueries({ queryKey: ['me'], refetchType: 'none' });

      await act(() => router.invalidate());

      await waitFor(() => {
        expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Sign in');
      });
    });
  });
});
