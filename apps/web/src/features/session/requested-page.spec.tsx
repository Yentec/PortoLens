import { act } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { apiFetch } from '../../api/api-fetch';
import { ledger, READ_WORKSPACE } from '../../test/ledger';
import { mockApi } from '../../test/mock-api';
import { problemResponse } from '../../test/problem-response';
import { renderApp } from '../../test/render-app';
import { heading, press, type } from '../../test/screen';
import { done, noSession, signedInWithWorkspace, WORKSPACE } from '../../test/session';

const ME = 'GET /api/v1/me';

/** Not the page that the home page leads to. */
const PAGE = `/workspaces/${WORKSPACE.id}/categories?period=2026-12#details`;

function open(path: string, me = noSession) {
  const { answers } = mockApi({
    [ME]: me,
    ...ledger,
    'POST /api/v1/auth/sign-in': done,
    'POST /api/v1/auth/sign-out': done,
  });
  const { queryClient, router } = renderApp(path);

  return {
    answers,
    history: router.history,
    router,
    signIn: async () => {
      await heading('Sign in');
      answers[ME] = signedInWithWorkspace;
      type('Email address', 'user@example.test');
      type('Password', 'correct horse battery');
      press('Sign in');
    },
    /** A call that finds out that the session has ended. */
    readWithoutSession: async () => {
      answers[ME] = noSession;
      await act(() =>
        queryClient.prefetchQuery({
          queryKey: ['probe'],
          queryFn: () => apiFetch({ parse: (value) => value }, '/api/v1/me'),
        }),
      );
    },
  };
}

describe('page asked for before signing in (ADR 0043)', () => {
  it('opens once signed in, with the rest of its address', async () => {
    const { history, signIn } = open(PAGE);
    await heading('Sign in');
    expect(history.location.href).toBe('/sign-in');

    await signIn();

    await heading('Categories');
    expect(history.location.href).toBe(PAGE);
    // Going back leads neither to the sign-in page nor to the page that sent there.
    expect(history.length).toBe(1);
  });

  it('opens again when the session ends while it is on the screen', async () => {
    const { history, readWithoutSession, signIn } = open(PAGE, signedInWithWorkspace);
    await heading('Categories');

    await readWithoutSession();
    await heading('Sign in');
    // Another call of the same page, whose answer comes later.
    await readWithoutSession();
    await signIn();

    await heading('Categories');
    expect(history.location.href).toBe(PAGE);
  });

  it('opens at once when the session was opened in another tab', async () => {
    const { answers, history, router } = open(PAGE);
    await heading('Sign in');
    answers[ME] = signedInWithWorkspace;

    await act(() => router.invalidate());

    await heading('Categories');
    expect(history.location.href).toBe(PAGE);
  });

  it('is forgotten when the user signs out', async () => {
    const { answers, history, signIn } = open(PAGE, signedInWithWorkspace);
    await heading('Categories');
    answers[ME] = noSession;

    press('Sign out');
    await signIn();

    await heading('Accounts');
    expect(history.location.href).toBe(`/workspaces/${WORKSPACE.id}/accounts`);
  });

  it('does not exist for someone else', async () => {
    const { answers, signIn } = open(PAGE);
    answers[READ_WORKSPACE] = () => problemResponse(404, 'NOT_FOUND');

    await signIn();

    expect(await heading('Page not found')).toBeDefined();
  });
});
