import { createHash } from 'node:crypto';

import { Logger } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Response } from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import {
  BetterAuth,
  NoPasswordError,
} from '../../src/modules/identity/infrastructure/better-auth.js';
import { Mailer } from '../../src/modules/platform/application/mailer.js';
import { expectProblem } from '../support/expect-problem.js';
import { fromWebApp } from '../support/from-web-app.js';
import type { RecordingMailer } from '../support/recording-mailer.js';
import { SESSION_COOKIE, sessionCookie } from '../support/session-cookie.js';
import { BREACHED_PASSWORD, startTestApp } from '../support/test-app.js';
import { testConfig } from '../support/test-config.js';
import { useTestDatabase } from './support/test-database.js';

const PASSWORD = 'correct horse battery';

describe('authentication routes (ADR 0033)', () => {
  const database = useTestDatabase();
  const config = () => testConfig({ DATABASE_URL: database.runtimeUrl });
  let app: NestExpressApplication;
  let mailer: RecordingMailer;
  let secret: string;
  let users = 0;

  beforeAll(async () => {
    const appConfig = config();
    secret = appConfig.auth.secret;
    app = await startTestApp(appConfig);
    mailer = app.get<RecordingMailer>(Mailer, { strict: false });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await app.close();
  });

  function newAddress(): string {
    users += 1;
    return `user-${users}@example.test`;
  }

  /** An account made without the routes, whose address is confirmed unless told otherwise. */
  async function createAccount({ verified = true } = {}): Promise<string> {
    const email = newAddress();
    const auth = app.get(BetterAuth, { strict: false });
    await auth.inLanguage('en', () =>
      auth.api.signUpEmail({ body: { email, password: PASSWORD, name: '' } }),
    );
    if (verified) {
      await database.asRuntime({}, (client) =>
        client.query('UPDATE "user" SET email_verified = true WHERE email = $1', [email]),
      );
    }
    return email;
  }

  const post = (path: string) => fromWebApp(app).post(`/api/v1/auth/${path}`);

  const signIn = (email: string, { password = PASSWORD, language = 'en' } = {}) =>
    post('sign-in').send({ email, password, language });

  const signUp = (email: string, { password = PASSWORD, language = 'en' } = {}) =>
    post('sign-up').send({ email, password, language });

  async function signUpDuration(email: string): Promise<number> {
    const start = performance.now();
    expect((await signUp(email)).status).toBe(202);
    return performance.now() - start;
  }

  const verifyEmail = (token: string, password = PASSWORD) =>
    post('verify-email').send({ token, password });

  const forgotPassword = (email: string, language = 'en') =>
    post('forgot-password').send({ email, language });

  const resetPassword = (token: string, password: string, language = 'en') =>
    post('reset-password').send({ token, password, language });

  /** Asks for a link to choose a new password, and returns its token. */
  async function resetToken(email: string): Promise<string> {
    expect((await forgotPassword(email)).status).toBe(202);
    return emailedToken(email);
  }

  const emailsTo = (email: string) => mailer.sent.filter(({ to }) => to === email);

  /** The token of the last email to this address, as the page opened by its link reads it. */
  function emailedToken(email: string): string {
    const link = /^http\S+$/m.exec(emailsTo(email).at(-1)?.text ?? '')?.[0] ?? '';
    return new URLSearchParams(new URL(link).hash.slice(1)).get('token') ?? '';
  }

  /** Whether each account with this address is confirmed: one entry, or none without account. */
  function confirmations(email: string): Promise<boolean[]> {
    return database.asRuntime({}, async (client) => {
      const { rows } = await client.query<{ email_verified: boolean }>(
        'SELECT email_verified FROM "user" WHERE email = $1',
        [email],
      );
      return rows.map((row) => row.email_verified);
    });
  }

  /** The `Set-Cookie` headers of the session: supertest types them as one string. */
  function setCookies(response: Response): string[] {
    const cookies = response.headers['set-cookie'] as unknown as string[] | undefined;
    return (cookies ?? []).filter((cookie) => cookie.startsWith(`${SESSION_COOKIE}=`));
  }

  /** The `Cookie` header that a browser sends after this response. */
  const cookieOf = (response: Response) => setCookies(response)[0]?.split(';')[0] ?? '';

  interface SessionRow {
    readonly token: string;
    readonly ip_address: string | null;
    readonly user_agent: string | null;
  }

  function sessionsOf(email: string): Promise<SessionRow[]> {
    return database.asRuntime({}, async (client) => {
      const { rows } = await client.query<SessionRow>(
        `SELECT s.token, s.ip_address, s.user_agent
         FROM session s JOIN "user" u ON u.id = s.user_id WHERE u.email = $1`,
        [email],
      );
      return rows;
    });
  }

  function silenceWarnings() {
    return vi.spyOn(Logger.prototype, 'warn').mockReturnValue(undefined);
  }

  describe('POST /api/v1/auth/sign-up', () => {
    it('creates an account that waits for its confirmation, and opens no session', async () => {
      const email = newAddress();

      const response = await signUp(email, { language: 'fr' });

      expect(response.status).toBe(202);
      expect(response.text).toBe('');
      expect(response.headers).not.toHaveProperty('set-cookie');
      expect(await confirmations(email)).toEqual([false]);
      expect(emailsTo(email)).toMatchObject([
        { kind: 'verify-email', subject: 'Confirmez votre adresse e-mail' },
      ]);
    });

    it('answers the same for an address with an account, whose owner alone is told', async () => {
      silenceWarnings();
      const email = await createAccount();
      const before = emailsTo(email).length;

      const created = await signUp(newAddress());
      const existing = await signUp(email.toUpperCase(), { password: 'another battery staple' });

      expect([existing.status, existing.text]).toEqual([created.status, created.text]);
      expect(Object.keys(existing.headers)).toEqual(Object.keys(created.headers));
      expect(
        emailsTo(email)
          .slice(before)
          .map(({ kind }) => kind),
      ).toEqual(['account-exists']);
      // The account keeps its password.
      expect((await signIn(email, { password: 'another battery staple' })).status).toBe(422);
      expect((await signIn(email)).status).toBe(204);
    });

    it('sends a new link when the account still waits for its confirmation', async () => {
      const email = newAddress();
      await signUp(email);

      expect((await signUp(email, { language: 'fr' })).status).toBe(202);

      expect(emailsTo(email).map(({ subject }) => subject)).toEqual([
        'Confirm your email address',
        'Confirmez votre adresse e-mail',
      ]);
      expect((await verifyEmail(emailedToken(email))).status).toBe(204);
    });

    it('creates one account when the same request arrives several times at once', async () => {
      const email = newAddress();
      vi.spyOn(Logger.prototype, 'error').mockReturnValue(undefined);

      const responses = await Promise.all(Array.from({ length: 5 }, () => signUp(email)));

      expect(responses.map(({ status }) => status)).toEqual([202, 202, 202, 202, 202]);
      expect(await confirmations(email)).toEqual([false]);
    });

    it('never answers a success when the account could not be created', async () => {
      const email = newAddress();
      vi.spyOn(Logger.prototype, 'error').mockReturnValue(undefined);
      await database.asOwner({}, (client) =>
        client.query('REVOKE INSERT ON "user" FROM app_runtime'),
      );

      try {
        expectProblem(await signUp(email), 500, 'INTERNAL_ERROR');
        expect(emailsTo(email)).toEqual([]);
      } finally {
        await database.asOwner({}, (client) =>
          client.query('GRANT INSERT ON "user" TO app_runtime'),
        );
      }
    });

    it('refuses a breached password, without an account nor an email', async () => {
      const email = newAddress();

      expectProblem(await signUp(email, { password: BREACHED_PASSWORD }), 422, 'PASSWORD_BREACHED');

      expect(await confirmations(email)).toEqual([]);
      expect(emailsTo(email)).toEqual([]);
    });

    it('takes 300 ms at least, whether the address has an account or not', async () => {
      const verified = await createAccount();
      const unverified = await createAccount({ verified: false });

      for (const email of [newAddress(), verified, unverified]) {
        // A timer may fire up to 1 ms early.
        expect(await signUpDuration(email)).toBeGreaterThanOrEqual(299);
      }
    });

    it('does not take longer for an account to confirm, as the resend of Better Auth does', async () => {
      const email = await createAccount({ verified: false });

      // The fastest of three: the machine may be busy, but that resend never takes less than 500 ms.
      const durations = [
        await signUpDuration(email),
        await signUpDuration(email),
        await signUpDuration(email),
      ];

      expect(Math.min(...durations)).toBeLessThan(490);
    });

    it('stops writing to an address after five emails in an hour, and answers the same', async () => {
      const warnings = silenceWarnings();
      const email = newAddress();

      for (let count = 0; count < 6; count += 1) {
        expect((await signUp(email)).status).toBe(202);
      }

      expect(emailsTo(email)).toHaveLength(5);
      expect(warnings.mock.calls).toEqual([
        ['Too many emails to one address in an hour, not sent: verify-email'],
      ]);
    });
  });

  describe('POST /api/v1/auth/verify-email', () => {
    it('confirms the address and opens a session', async () => {
      const email = newAddress();
      await signUp(email);

      const response = await verifyEmail(emailedToken(email)).set('User-Agent', 'Browser');

      expect(response.status).toBe(204);
      expect(setCookies(response)).toHaveLength(1);
      expect(await confirmations(email)).toEqual([true]);
      expect(await sessionsOf(email)).toMatchObject([
        { ip_address: '127.0.0.1', user_agent: 'Browser' },
      ]);
    });

    it('does not confirm an account that someone else created with this address', async () => {
      silenceWarnings();
      const email = newAddress();
      const attacker = { password: 'password of the attacker' };
      await signUp(email, attacker);
      // The owner signs up in turn, with a password of their own, and opens the link they receive.
      await signUp(email);

      const response = await verifyEmail(emailedToken(email));

      expectProblem(response, 422, 'INVALID_CREDENTIALS');
      expect(response.headers).not.toHaveProperty('set-cookie');
      expect(await confirmations(email)).toEqual([false]);
      expectProblem(await signIn(email, attacker), 422, 'EMAIL_NOT_VERIFIED');
    });

    it('never confirms an address without a password, even by mistake in our code', async () => {
      const email = newAddress();
      await signUp(email);
      const { api } = app.get(BetterAuth, { strict: false });

      await expect(api.verifyEmail({ query: { token: emailedToken(email) } })).rejects.toThrow(
        NoPasswordError,
      );
      expect(await confirmations(email)).toEqual([false]);
    });

    it('accepts the link again, but only with the password', async () => {
      silenceWarnings();
      const email = newAddress();
      await signUp(email);
      const token = emailedToken(email);
      await verifyEmail(token);

      expect((await verifyEmail(token)).status).toBe(204);
      expectProblem(await verifyEmail(token, 'wrong battery'), 422, 'INVALID_CREDENTIALS');
      expect(await sessionsOf(email)).toHaveLength(2);
    });

    it('refuses a changed link, and one whose account was deleted', async () => {
      const email = newAddress();
      await signUp(email);
      const token = emailedToken(email);
      const [header = '', payload = '', signature = ''] = token.split('.');
      const otherPayload = Buffer.from(
        Buffer.from(payload, 'base64url').toString().replace(email, 'other@example.test'),
      ).toString('base64url');

      const changed = await verifyEmail([header, otherPayload, signature].join('.'));
      expectProblem(changed, 422, 'VERIFICATION_TOKEN_INVALID');

      await database.asOwner({}, (client) =>
        client.query('DELETE FROM "user" WHERE email = $1', [email]),
      );
      expectProblem(await verifyEmail(token), 422, 'VERIFICATION_TOKEN_INVALID');
    });

    it('refuses a link after one hour', async () => {
      const email = newAddress();
      await signUp(email);
      vi.useFakeTimers({ toFake: ['Date'] });

      vi.setSystemTime(Date.now() + 61 * 60_000);

      expectProblem(await verifyEmail(emailedToken(email)), 422, 'VERIFICATION_TOKEN_INVALID');
      expect(await confirmations(email)).toEqual([false]);
    });
  });

  describe('POST /api/v1/auth/forgot-password', () => {
    it('answers the same whether the address has an account or not', async () => {
      silenceWarnings();
      const email = await createAccount();
      const unknown = newAddress();

      const known = await forgotPassword(email.toUpperCase(), 'fr');
      const other = await forgotPassword(unknown, 'fr');

      expect([known.status, known.text]).toEqual([202, '']);
      expect([other.status, other.text]).toEqual([202, '']);
      expect(Object.keys(other.headers)).toEqual(Object.keys(known.headers));
      expect(emailsTo(email).at(-1)).toMatchObject({
        kind: 'reset-password',
        subject: 'Choisissez un nouveau mot de passe',
      });
      // Nobody receives an email from us about an account that does not exist.
      expect(emailsTo(unknown)).toEqual([]);
    });

    it('takes 300 ms at least, whether the address has an account or not', async () => {
      silenceWarnings();

      for (const email of [await createAccount(), newAddress()]) {
        const start = performance.now();
        await forgotPassword(email);
        // A timer may fire up to 1 ms early.
        expect(performance.now() - start).toBeGreaterThanOrEqual(299);
      }
    });
  });

  describe('POST /api/v1/auth/reset-password', () => {
    const NEW_PASSWORD = 'another battery staple';

    it('replaces the password, closes every session and opens none', async () => {
      silenceWarnings();
      const email = await createAccount();
      const other = await createAccount();
      await signIn(email);
      await signIn(email);
      await signIn(other);

      const response = await resetPassword(await resetToken(email), NEW_PASSWORD);

      expect(response.status).toBe(204);
      expect(response.headers).not.toHaveProperty('set-cookie');
      expect(await sessionsOf(email)).toEqual([]);
      expect(await sessionsOf(other)).toHaveLength(1);
      expectProblem(await signIn(email), 422, 'INVALID_CREDENTIALS');
      expect((await signIn(email, { password: NEW_PASSWORD })).status).toBe(204);
    });

    it('tells the owner of the account, even when the address has received its share', async () => {
      silenceWarnings();
      const email = await createAccount();
      const token = await resetToken(email);
      for (let count = 0; count < 5; count += 1) {
        await signUp(email);
      }
      const before = emailsTo(email).length;

      await resetPassword(token, NEW_PASSWORD, 'fr');

      expect(emailsTo(email).slice(before)).toMatchObject([
        { kind: 'password-changed', subject: 'Votre mot de passe a été modifié' },
      ]);
    });

    it('gives back an address with which someone else had signed up', async () => {
      silenceWarnings();
      const email = newAddress();
      const attacker = { password: 'password of the attacker' };
      await signUp(email, attacker);
      const attackerLink = emailedToken(email);

      expect((await resetPassword(await resetToken(email), PASSWORD)).status).toBe(204);

      expect(await confirmations(email)).toEqual([true]);
      expect((await signIn(email)).status).toBe(204);
      expectProblem(await signIn(email, attacker), 422, 'INVALID_CREDENTIALS');
      expectProblem(await verifyEmail(attackerLink, attacker.password), 422, 'INVALID_CREDENTIALS');
    });

    it('accepts a link once, and none of the older ones after it', async () => {
      const email = await createAccount();
      const other = await createAccount();
      const older = await resetToken(email);
      const otherToken = await resetToken(other);
      const token = await resetToken(email);

      expect((await resetPassword(token, NEW_PASSWORD)).status).toBe(204);

      for (const used of [token, older]) {
        const response = await resetPassword(used, 'yet another staple');
        expectProblem(response, 422, 'RESET_TOKEN_INVALID');
      }
      expect((await signIn(email, { password: NEW_PASSWORD })).status).toBe(204);
      // The links of someone else still work.
      expect((await resetPassword(otherToken, NEW_PASSWORD)).status).toBe(204);
    });

    it('refuses a link after one hour, and one that we never sent', async () => {
      const email = await createAccount();
      const token = await resetToken(email);
      expectProblem(await resetPassword('unknown', NEW_PASSWORD), 422, 'RESET_TOKEN_INVALID');
      vi.useFakeTimers({ toFake: ['Date'] });

      vi.setSystemTime(Date.now() + 61 * 60_000);

      expectProblem(await resetPassword(token, NEW_PASSWORD), 422, 'RESET_TOKEN_INVALID');
      expect((await signIn(email)).status).toBe(204);
    });

    it('refuses a breached password and leaves the link usable', async () => {
      const email = await createAccount();
      const token = await resetToken(email);

      expectProblem(await resetPassword(token, BREACHED_PASSWORD), 422, 'PASSWORD_BREACHED');

      expect((await resetPassword(token, NEW_PASSWORD)).status).toBe(204);
    });

    it('keeps the old password when the sessions cannot be closed', async () => {
      silenceWarnings();
      const email = await createAccount();
      await signIn(email);
      const token = await resetToken(email);
      const sent = emailsTo(email).length;
      vi.spyOn(Logger.prototype, 'error').mockReturnValue(undefined);
      await database.asOwner({}, (client) =>
        client.query('REVOKE DELETE ON session FROM app_runtime'),
      );

      try {
        expectProblem(await resetPassword(token, NEW_PASSWORD), 500, 'INTERNAL_ERROR');
        expect((await signIn(email)).status).toBe(204);
        expect(emailsTo(email)).toHaveLength(sent);
      } finally {
        await database.asOwner({}, (client) =>
          client.query('GRANT DELETE ON session TO app_runtime'),
        );
      }
      // Nothing was used up: the same link works.
      expect((await resetPassword(token, NEW_PASSWORD)).status).toBe(204);
    });
  });

  describe('POST /api/v1/auth/sign-in', () => {
    it('answers 204 with the cookie of a session, and nothing about the account', async () => {
      const email = await createAccount();

      const response = await signIn(email);

      expect(response.status).toBe(204);
      expect(response.text).toBe('');
      expect(response.headers['set-cookie']).toHaveLength(1);
      const [cookie = ''] = setCookies(response);
      expect(cookie.split('; ').slice(1).sort()).toEqual([
        'HttpOnly',
        'Max-Age=604800',
        'Path=/',
        'SameSite=Lax',
        'Secure',
      ]);
      const [token = ''] = decodeURIComponent(cookieOf(response).split('=')[1] ?? '').split('.');
      expect((await sessionsOf(email)).map((session) => session.token)).toEqual([
        createHash('sha256').update(token).digest('base64url'),
      ]);
    });

    it('accepts the address in any case', async () => {
      const email = await createAccount();

      expect((await signIn(email.toUpperCase())).status).toBe(204);
    });

    it('records the address of the connection, not one that the client claims', async () => {
      const email = await createAccount();

      await signIn(email)
        .set('User-Agent', 'x'.repeat(2_000))
        .set('X-Forwarded-For', '203.0.113.9')
        .set('X-Portolens-Client-Ip', '203.0.113.9');

      expect(await sessionsOf(email)).toMatchObject([
        { ip_address: '127.0.0.1', user_agent: 'x'.repeat(512) },
      ]);
    });

    it('gives the same answer to a wrong password and to an unknown address', async () => {
      silenceWarnings();
      const email = await createAccount();
      const unverified = await createAccount({ verified: false });
      const sent = mailer.sent.length;

      const refused = [
        await signIn(email, { password: 'wrong horse battery' }),
        await signIn('nobody@example.test'),
        // Whoever does not know the password must not learn that the account waits for its link.
        await signIn(unverified, { password: 'wrong horse battery' }),
      ];

      for (const response of refused) {
        expectProblem(response, 422, 'INVALID_CREDENTIALS');
        expect(response.headers).not.toHaveProperty('set-cookie');
      }
      expect(mailer.sent).toHaveLength(sent);
      const bodies = refused.map(({ body }) => ({ ...(body as object), requestId: '' }));
      expect(bodies[1]).toEqual(bodies[0]);
      expect(bodies[2]).toEqual(bodies[0]);
    });

    it('takes 300 ms at least to refuse, whatever the reason', async () => {
      silenceWarnings();
      const email = await createAccount();
      const unverified = await createAccount({ verified: false });

      for (const attempt of [
        () => signIn(email, { password: 'wrong horse battery' }),
        () => signIn('nobody@example.test'),
        () => signIn(unverified),
      ]) {
        const start = performance.now();
        expect((await attempt()).status).toBe(422);
        // A timer may fire up to 1 ms early.
        expect(performance.now() - start).toBeGreaterThanOrEqual(299);
      }
    });

    it('sends a new link when the password is right but the address is not confirmed', async () => {
      const email = await createAccount({ verified: false });
      const sent = mailer.sent.length;

      const response = await signIn(email, { language: 'fr' });

      expectProblem(response, 422, 'EMAIL_NOT_VERIFIED');
      expect(response.headers).not.toHaveProperty('set-cookie');
      expect(await sessionsOf(email)).toEqual([]);
      expect(mailer.sent.slice(sent)).toMatchObject([
        { kind: 'verify-email', to: email, subject: 'Confirmez votre adresse e-mail' },
      ]);
    });
  });

  describe('POST /api/v1/auth/sign-out', () => {
    it('closes this session and no other, and removes the cookie', async () => {
      const email = await createAccount();
      const cookie = cookieOf(await signIn(email));
      await signIn(email);

      const response = await post('sign-out').set('Cookie', cookie);

      expect(response.status).toBe(204);
      expect(setCookies(response)).toHaveLength(1);
      expect(setCookies(response)[0]).toContain(`${SESSION_COOKIE}=;`);
      expect(setCookies(response)[0]).toContain('Max-Age=0');
      expect(await sessionsOf(email)).toHaveLength(1);
    });

    it('succeeds again with the cookie of a closed session', async () => {
      const cookie = cookieOf(await signIn(await createAccount()));

      expect((await post('sign-out').set('Cookie', cookie)).status).toBe(204);
      expect((await post('sign-out').set('Cookie', cookie)).status).toBe(204);
      const unknown = sessionCookie('never issued', secret);
      expect((await post('sign-out').set('Cookie', unknown)).status).toBe(204);
    });

    it('never answers a success while the session is still open', async () => {
      const email = await createAccount();
      const cookie = cookieOf(await signIn(email));
      const errors = vi.spyOn(Logger.prototype, 'error').mockReturnValue(undefined);
      await database.asOwner({}, (client) =>
        client.query('REVOKE DELETE ON session FROM app_runtime'),
      );

      try {
        const response = await post('sign-out').set('Cookie', cookie);

        expectProblem(response, 500, 'INTERNAL_ERROR');
        expect(response.headers).not.toHaveProperty('set-cookie');
        expect(await sessionsOf(email)).toHaveLength(1);
        expect(errors.mock.calls.map(([line]) => String(line))).toContainEqual(
          expect.stringContaining('SessionStillOpenError'),
        );
      } finally {
        await database.asOwner({}, (client) =>
          client.query('GRANT DELETE ON session TO app_runtime'),
        );
      }
    });
  });
});
