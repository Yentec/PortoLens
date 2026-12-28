import { act, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { mockApi } from '../../test/mock-api';
import { problemResponse } from '../../test/problem-response';
import { renderApp } from '../../test/render-app';
import { alertText, heading, press, type } from '../../test/screen';
import { done, noSession, signedIn } from '../../test/session';

const ME = 'GET /api/v1/me';
const VERIFY = 'POST /api/v1/auth/verify-email';
const TOKEN = 'aB3.c-D_4.SENTINEL';
const PASSWORD = 'correct horse battery';

async function openLink(token = TOKEN) {
  const app = renderApp(`/verify-email#token=${token}`);
  await heading('Confirm your address');
  return app;
}

describe('address confirmation page (ADR 0036)', () => {
  it('confirms the address with the token of the link, and opens the home page', async () => {
    const { answers, sentTo } = mockApi({ [ME]: noSession, [VERIFY]: done });
    await openLink();
    answers[ME] = signedIn;
    type('Password', PASSWORD);

    press('Confirm my address');

    expect(await heading('Create your workspace')).toBeDefined();
    expect(sentTo(VERIFY)).toEqual([{ token: TOKEN, password: PASSWORD }]);
  });

  it('removes the token from the address, and from the pages to go back to', async () => {
    mockApi({});

    const { router } = await openLink();

    await waitFor(() => {
      expect(router.state.location.href).toBe('/verify-email');
    });
    expect(router.history.length).toBe(1);
    expect(document.body.innerHTML).not.toContain('SENTINEL');
  });

  it('takes the token of another link opened in the same tab', async () => {
    const { sentTo } = mockApi({ [VERIFY]: () => problemResponse(422, 'INVALID_CREDENTIALS') });
    const { router } = await openLink();

    act(() => {
      router.history.push('/verify-email#token=another');
    });
    await waitFor(() => {
      expect(router.state.location.href).toBe('/verify-email');
    });
    type('Password', PASSWORD);
    press('Confirm my address');

    await alertText();
    expect(sentTo(VERIFY)).toMatchObject([{ token: 'another' }]);
  });

  it('forgets what was loaded for whoever was signed in there', async () => {
    mockApi({ [ME]: signedIn, [VERIFY]: done });
    const { queryClient } = await openLink();
    queryClient.setQueryData(['amounts'], 'SENTINEL');
    type('Password', PASSWORD);

    press('Confirm my address');

    await heading('Create your workspace');
    expect(queryClient.getQueryData(['amounts'])).toBeUndefined();
  });

  it('leads to the sign-in page when the link is too old, to receive another one', async () => {
    mockApi({ [VERIFY]: () => problemResponse(422, 'VERIFICATION_TOKEN_INVALID') });
    await openLink();
    type('Password', PASSWORD);

    press('Confirm my address');

    expect(await alertText()).toBe(
      'This link is not valid or has expired. Sign in to receive a new one.',
    );
    expect(screen.getByRole('link', { name: 'Sign in' }).getAttribute('href')).toBe('/sign-in');
  });

  it.each(['/verify-email', '/verify-email#token=', '/verify-email#other=1'])(
    'asks for the whole link when opened with %s',
    async (path) => {
      mockApi({});

      renderApp(path);

      expect(await alertText()).toBe(
        'This link is incomplete. Open the one of the email again, or sign in to receive a new one.',
      );
      expect(screen.queryByLabelText('Password')).toBeNull();
    },
  );
});
