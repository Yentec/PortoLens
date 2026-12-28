import { createHash } from 'node:crypto';

import { Logger } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request, { type Response } from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { BetterAuth } from '../../src/modules/identity/infrastructure/better-auth.js';
import { Mailer } from '../../src/modules/platform/application/mailer.js';
import { expectProblem } from '../support/expect-problem.js';
import type { RecordingMailer } from '../support/recording-mailer.js';
import { SESSION_COOKIE, sessionCookie } from '../support/session-cookie.js';
import { startTestApp } from '../support/test-app.js';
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
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await app.close();
  });

  /** An account made without the routes, whose address is confirmed unless told otherwise. */
  async function createAccount({ verified = true } = {}): Promise<string> {
    users += 1;
    const email = `user-${users}@example.test`;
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

  const post = (path: string) => request(app.getHttpServer()).post(`/api/v1/auth/${path}`);

  const signIn = (email: string, { password = PASSWORD, language = 'en' } = {}) =>
    post('sign-in').send({ email, password, language });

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
