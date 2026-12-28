import { fireEvent, screen, waitFor } from '@testing-library/react';
import i18next from 'i18next';
import { describe, expect, it } from 'vitest';

import { mockApi } from '../../test/mock-api';
import { problemResponse } from '../../test/problem-response';
import { renderApp } from '../../test/render-app';
import { done, noSession, signedIn } from '../../test/session';

const ME = 'GET /api/v1/me';
const SIGN_IN = 'POST /api/v1/auth/sign-in';
const SIGN_OUT = 'POST /api/v1/auth/sign-out';

const CREDENTIALS = { email: 'user@example.test', password: 'correct horse battery' };

const heading = (name: string) => screen.findByRole('heading', { level: 1, name });
const field = (label: string) => screen.getByLabelText<HTMLInputElement>(label);
const type = (label: string, value: string) => {
  fireEvent.change(field(label), { target: { value } });
};
const submit = () => {
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
};
const alert = async () => (await screen.findByRole('alert')).textContent;

async function openSignIn({ email, password } = CREDENTIALS) {
  const app = renderApp('/sign-in');
  await heading('Sign in');
  type('Email address', email);
  type('Password', password);
  return app;
}

describe('sign-in page (ADR 0036)', () => {
  it('opens the session, and the home page of whoever has signed in', async () => {
    const { answers, sentTo } = mockApi({ [ME]: noSession, [SIGN_IN]: done });
    const { currentPath } = await openSignIn();
    answers[ME] = signedIn;

    submit();

    expect(await heading('Home')).toBeDefined();
    expect(currentPath()).toBe('/');
    expect(sentTo(SIGN_IN)).toEqual([{ ...CREDENTIALS, language: 'en' }]);
  });

  it('forgets what was loaded for the previous user', async () => {
    const { answers } = mockApi({ [ME]: noSession, [SIGN_IN]: done });
    const { queryClient } = await openSignIn();
    answers[ME] = signedIn;
    queryClient.setQueryData(['amounts'], 'SENTINEL');

    submit();

    await heading('Home');
    expect(queryClient.getQueryData(['amounts'])).toBeUndefined();
  });

  it('sends the language of the interface, for the email that may follow', async () => {
    const { sentTo } = mockApi({ [SIGN_IN]: () => problemResponse(422, 'EMAIL_NOT_VERIFIED') });
    await openSignIn();

    await i18next.changeLanguage('fr');
    fireEvent.click(await screen.findByRole('button', { name: 'Se connecter' }));

    expect(await alert()).toBe(
      'Cette adresse e-mail n’est pas encore confirmée. Nous venons de vous envoyer un nouveau lien.',
    );
    expect(sentTo(SIGN_IN)).toMatchObject([{ language: 'fr' }]);
  });

  it('keeps what was typed after a refusal, to be corrected', async () => {
    mockApi({ [SIGN_IN]: () => problemResponse(422, 'INVALID_CREDENTIALS') });
    const { currentPath } = await openSignIn();

    submit();

    expect(await alert()).toBe('The email address or the password is incorrect.');
    expect(field('Email address').value).toBe(CREDENTIALS.email);
    expect(field('Password').value).toBe(CREDENTIALS.password);
    expect(currentPath()).toBe('/sign-in');
  });

  it('says what to correct without calling the API, and moves there', async () => {
    const { sentTo } = mockApi({ [SIGN_IN]: () => problemResponse(422, 'INVALID_CREDENTIALS') });
    await openSignIn({ email: 'user@', password: '' });

    submit();

    expect(await alert()).toBe('Some of the information entered is not valid.');
    const email = field('Email address');
    expect(email.getAttribute('aria-invalid')).toBe('true');
    expect(document.getElementById(email.getAttribute('aria-describedby') ?? '')?.textContent).toBe(
      'Enter a complete address, such as name@example.com.',
    );
    expect(screen.getByText('Enter your password.')).toBeDefined();
    expect(document.activeElement).toBe(email);
    expect(sentTo(SIGN_IN)).toEqual([]);

    type('Email address', CREDENTIALS.email);
    type('Password', CREDENTIALS.password);
    submit();

    expect(
      await screen.findByText('The email address or the password is incorrect.'),
    ).toBeDefined();
    expect(email.getAttribute('aria-invalid')).toBe('false');
    expect(screen.queryByText('Enter your password.')).toBeNull();
  });

  it('shows in the same way what only the API refuses', async () => {
    const errors = [{ path: ['email'], code: 'invalid_format' as const }];
    mockApi({ [SIGN_IN]: () => problemResponse(400, 'VALIDATION_FAILED', { errors }) });
    await openSignIn();

    submit();

    expect(await alert()).toBe('Some of the information entered is not valid.');
    expect(field('Email address').getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe(field('Email address'));
  });

  it('sends one request however many times the button is pressed', async () => {
    let answer: (response: Response) => void = () => undefined;
    const pending = new Promise<Response>((resolve) => {
      answer = resolve;
    });
    const { answers, sentTo } = mockApi({ [ME]: noSession, [SIGN_IN]: () => pending });
    await openSignIn();
    answers[ME] = signedIn;

    submit();
    const button = screen.getByRole('button', { name: 'Sign in' });
    await waitFor(() => {
      expect(button.getAttribute('aria-disabled')).toBe('true');
    });
    type('Password', 'typed while waiting');
    submit();
    answer(done());

    await heading('Home');
    expect(sentTo(SIGN_IN)).toHaveLength(1);
  });

  it('shows the password on demand only', async () => {
    mockApi({});
    await openSignIn();
    expect(field('Password').type).toBe('password');

    fireEvent.click(screen.getByRole('checkbox', { name: 'Show the password' }));

    expect(field('Password').type).toBe('text');
    expect(field('Password').value).toBe(CREDENTIALS.password);
  });

  it('keeps no password in memory once the page is left', async () => {
    const { answers } = mockApi({
      [ME]: noSession,
      [SIGN_IN]: () => problemResponse(422, 'INVALID_CREDENTIALS'),
    });
    const { queryClient, router } = await openSignIn();
    answers[ME] = signedIn;
    submit();
    await alert();

    await router.navigate({ to: '/' });
    await heading('Home');

    await waitFor(() => {
      expect(queryClient.getMutationCache().getAll()).toEqual([]);
    });
  });
});

describe('sign-out (ADR 0036)', () => {
  const signOut = () => {
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
  };

  it('closes the session, and forgets everything that was loaded', async () => {
    const { answers, sentTo } = mockApi({ [ME]: signedIn, [SIGN_OUT]: done });
    const { currentPath, queryClient } = renderApp('/');
    await heading('Home');
    queryClient.setQueryData(['amounts'], 'SENTINEL');
    answers[ME] = noSession;

    signOut();

    expect(await heading('Sign in')).toBeDefined();
    expect(currentPath()).toBe('/sign-in');
    expect(sentTo(SIGN_OUT)).toHaveLength(1);
    expect(queryClient.getQueryCache().getAll()).toEqual([]);
  });

  it('does not pretend to be signed out when the API could not do it', async () => {
    mockApi({ [ME]: signedIn, [SIGN_OUT]: () => problemResponse(503, 'SERVICE_UNAVAILABLE') });
    const { currentPath } = renderApp('/');
    await heading('Home');

    signOut();

    expect(await alert()).toBe(
      'The service is temporarily unavailable. Please try again in a moment.',
    );
    expect(currentPath()).toBe('/');
  });
});
