import { fireEvent, screen } from '@testing-library/react';
import i18next from 'i18next';
import { describe, expect, it } from 'vitest';

import { mockApi } from '../../test/mock-api';
import { problemResponse } from '../../test/problem-response';
import { renderApp } from '../../test/render-app';
import { alertText, field, heading, press, type } from '../../test/screen';
import { accepted, noSession, signedIn } from '../../test/session';

const ME = 'GET /api/v1/me';
const FORGOT = 'POST /api/v1/auth/forgot-password';
const EMAIL = 'user@example.test';

async function openForgotPassword(email = EMAIL) {
  renderApp('/forgot-password');
  await heading('Forgotten password');
  type('Email address', email);
}

describe('forgotten password page (ADR 0036)', () => {
  it('asks for a link, without telling whether the address has an account', async () => {
    const { sentTo } = mockApi({ [FORGOT]: accepted });
    await openForgotPassword();

    press('Send me a link');

    const title = await heading('Check your inbox');
    expect(document.activeElement).toBe(title);
    expect(
      screen.getByText(
        'If user@example.test has an account, we have sent an email to this address.',
      ),
    ).toBeDefined();
    expect(sentTo(FORGOT)).toEqual([{ email: EMAIL, language: 'en' }]);
  });

  it('asks for an email in the language of the interface', async () => {
    const { sentTo } = mockApi({ [FORGOT]: accepted });
    await openForgotPassword();

    await i18next.changeLanguage('fr');
    fireEvent.click(await screen.findByRole('button', { name: 'Recevoir un lien' }));

    expect(await heading('Consultez votre boîte e-mail')).toBeDefined();
    expect(sentTo(FORGOT)).toMatchObject([{ language: 'fr' }]);
  });

  it('never says that an email was sent when the API has refused', async () => {
    mockApi({ [FORGOT]: () => problemResponse(429, 'RATE_LIMITED') });
    await openForgotPassword();

    press('Send me a link');

    expect(await alertText()).toBe('Too many requests. Wait a minute, then try again.');
    expect(field('Email address').value).toBe(EMAIL);
  });

  it('is linked with the sign-in page, both ways', async () => {
    mockApi({ [ME]: noSession });
    renderApp('/sign-in');

    fireEvent.click(await screen.findByRole('link', { name: 'Forgot your password?' }));
    fireEvent.click(await screen.findByRole('link', { name: 'Back to the sign-in page' }));

    expect(await heading('Sign in')).toBeDefined();
  });

  it('opens with a session too: a link that is too old leads there', async () => {
    mockApi({ [ME]: signedIn });
    renderApp('/reset-password');

    fireEvent.click(await screen.findByRole('link', { name: 'Ask for a new link' }));

    expect(await heading('Forgotten password')).toBeDefined();
  });
});
