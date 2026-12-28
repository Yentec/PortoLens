import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import i18next from 'i18next';
import { describe, expect, it } from 'vitest';

import { mockApi } from '../../test/mock-api';
import { problemResponse } from '../../test/problem-response';
import { renderApp } from '../../test/render-app';
import { alertText, descriptionOf, field, heading, press, type } from '../../test/screen';
import { done, noSession } from '../../test/session';

const ME = 'GET /api/v1/me';
const RESET = 'POST /api/v1/auth/reset-password';
const TOKEN = 'aB3-D_4SENTINEL';
const PASSWORD = 'correct horse battery';

async function openLink() {
  const app = renderApp(`/reset-password#token=${TOKEN}`);
  await heading('Choose a new password');
  return app;
}

describe('new password page (ADR 0036)', () => {
  it('changes the password with the token of the link, then leads to the sign-in page', async () => {
    const { sentTo } = mockApi({ [ME]: noSession, [RESET]: done });
    await openLink();
    type('New password', PASSWORD);

    press('Change my password');

    const title = await heading('Your password has been changed');
    expect(document.activeElement).toBe(title);
    expect(sentTo(RESET)).toEqual([{ token: TOKEN, password: PASSWORD, language: 'en' }]);

    fireEvent.click(screen.getByRole('link', { name: 'Sign in' }));
    expect(await heading('Sign in')).toBeDefined();
  });

  it('tells the change by email in the language of the interface', async () => {
    const { sentTo } = mockApi({ [RESET]: done });
    await openLink();
    type('New password', PASSWORD);

    await i18next.changeLanguage('fr');
    fireEvent.click(await screen.findByRole('button', { name: 'Changer mon mot de passe' }));

    expect(await heading('Votre mot de passe a été modifié')).toBeDefined();
    expect(sentTo(RESET)).toMatchObject([{ language: 'fr' }]);
  });

  it('removes the token from the address, and from the pages to go back to', async () => {
    mockApi({});

    const { router } = await openLink();

    await waitFor(() => {
      expect(router.state.location.href).toBe('/reset-password');
    });
    expect(router.history.length).toBe(1);
    expect(document.body.innerHTML).not.toContain('SENTINEL');
  });

  it('forgets what was loaded: the API has closed the sessions of the account', async () => {
    mockApi({ [RESET]: done });
    const { queryClient } = await openLink();
    queryClient.setQueryData(['amounts'], 'SENTINEL');
    type('New password', PASSWORD);

    press('Change my password');

    await heading('Your password has been changed');
    expect(queryClient.getQueryData(['amounts'])).toBeUndefined();
  });

  it('gives the rule of the password before it is broken', async () => {
    const { sentTo } = mockApi({ [RESET]: done });
    await openLink();
    expect(descriptionOf('New password')).toBe('Choose a password of 12 to 128 characters.');
    expect(field('New password').autocomplete).toBe('new-password');
    type('New password', 'elevenchars');

    press('Change my password');

    await waitFor(() => {
      expect(field('New password').getAttribute('aria-invalid')).toBe('true');
    });
    expect(sentTo(RESET)).toEqual([]);
  });

  it('tries another password with the same link after a refusal', async () => {
    const { answers, sentTo } = mockApi({
      [RESET]: () => problemResponse(422, 'PASSWORD_BREACHED'),
    });
    await openLink();
    type('New password', 'password1234');
    press('Change my password');
    expect(await alertText()).toBe(
      'This password appears in a known data breach. Please choose another one.',
    );

    answers[RESET] = done;
    type('New password', PASSWORD);
    press('Change my password');

    await heading('Your password has been changed');
    expect(sentTo(RESET)).toMatchObject([
      { token: TOKEN, password: 'password1234' },
      { token: TOKEN, password: PASSWORD },
    ]);
  });

  it('leads to a new link when this one is too old', async () => {
    mockApi({ [RESET]: () => problemResponse(422, 'RESET_TOKEN_INVALID') });
    await openLink();
    type('New password', PASSWORD);

    press('Change my password');

    expect(await alertText()).toBe('This link is not valid or has expired. Ask for a new one.');
    expect(screen.getByRole('link', { name: 'Ask for a new link' }).getAttribute('href')).toBe(
      '/forgot-password',
    );
  });

  it('asks for a password again when another link is opened in the same tab', async () => {
    mockApi({ [RESET]: done });
    const { router } = await openLink();
    type('New password', PASSWORD);
    press('Change my password');
    await heading('Your password has been changed');

    act(() => {
      router.history.push('/reset-password#token=another');
    });

    expect(await heading('Choose a new password')).toBeDefined();
    expect(field('New password').value).toBe('');
  });

  it('asks for the whole link when opened without a token', async () => {
    mockApi({});

    renderApp('/reset-password');

    expect(await alertText()).toBe(
      'This link is incomplete. Open the one of the email again, or ask for a new one.',
    );
    expect(screen.queryByLabelText('New password')).toBeNull();
  });
});
