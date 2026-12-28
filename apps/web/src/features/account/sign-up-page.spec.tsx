import { fireEvent, screen, waitFor } from '@testing-library/react';
import i18next from 'i18next';
import { describe, expect, it } from 'vitest';

import { mockApi } from '../../test/mock-api';
import { problemResponse } from '../../test/problem-response';
import { renderApp } from '../../test/render-app';
import { alertText, descriptionOf, field, heading, press, type } from '../../test/screen';
import { accepted, noSession, signedIn } from '../../test/session';

const ME = 'GET /api/v1/me';
const SIGN_UP = 'POST /api/v1/auth/sign-up';
const CREDENTIALS = { email: 'user@example.test', password: 'correct horse battery' };

async function openSignUp({ email, password } = CREDENTIALS) {
  const app = renderApp('/sign-up');
  await heading('Create an account');
  type('Email address', email);
  type('Password', password);
  return app;
}

describe('sign-up page (ADR 0036)', () => {
  it('sends the account, then asks to open the email', async () => {
    const { sentTo } = mockApi({ [ME]: noSession, [SIGN_UP]: accepted });
    const { queryClient } = await openSignUp();

    press('Create my account');

    const title = await heading('Check your inbox');
    expect(document.activeElement).toBe(title);
    expect(screen.getByText('We have sent an email to user@example.test.')).toBeDefined();
    expect(sentTo(SIGN_UP)).toEqual([{ ...CREDENTIALS, language: 'en' }]);
    // The password is forgotten with the form, although the page has not changed.
    await waitFor(() => {
      expect(queryClient.getMutationCache().getAll()).toEqual([]);
    });
  });

  it('asks for an email in the language of the interface', async () => {
    const { sentTo } = mockApi({ [ME]: noSession, [SIGN_UP]: accepted });
    await openSignUp();

    await i18next.changeLanguage('fr');
    fireEvent.click(await screen.findByRole('button', { name: 'Créer mon compte' }));

    expect(await heading('Consultez votre boîte e-mail')).toBeDefined();
    expect(sentTo(SIGN_UP)).toMatchObject([{ language: 'fr' }]);
  });

  it('gives the rule of the password before it is broken', async () => {
    const { sentTo } = mockApi({ [ME]: noSession, [SIGN_UP]: accepted });
    await openSignUp({ ...CREDENTIALS, password: 'elevenchars' });
    const rule = 'Choose a password of 12 to 128 characters.';
    expect(descriptionOf('Password')).toBe(rule);
    expect(field('Password').autocomplete).toBe('new-password');

    press('Create my account');

    await waitFor(() => {
      expect(field('Password').getAttribute('aria-invalid')).toBe('true');
    });
    expect(descriptionOf('Password')).toBe(rule);
    expect(sentTo(SIGN_UP)).toEqual([]);
  });

  it('says why a password that follows the rule is refused', async () => {
    mockApi({ [ME]: noSession, [SIGN_UP]: () => problemResponse(422, 'PASSWORD_BREACHED') });
    await openSignUp();

    press('Create my account');

    expect(await alertText()).toBe(
      'This password appears in a known data breach. Please choose another one.',
    );
    expect(field('Email address').value).toBe(CREDENTIALS.email);
  });

  it('is linked with the sign-in page, both ways', async () => {
    mockApi({ [ME]: noSession });
    renderApp('/sign-in');

    fireEvent.click(await screen.findByRole('link', { name: 'No account yet? Create one' }));
    fireEvent.click(await screen.findByRole('link', { name: 'Already have an account? Sign in' }));

    expect(await heading('Sign in')).toBeDefined();
  });

  it('is only for visitors without a session', async () => {
    mockApi({ [ME]: signedIn });

    renderApp('/sign-up');

    expect(await heading('Create your workspace')).toBeDefined();
  });
});
