import type { NestExpressApplication } from '@nestjs/platform-express';
import request, { type Response } from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { BetterAuth } from '../../src/modules/identity/infrastructure/better-auth.js';
import { expectProblem } from '../support/expect-problem.js';
import { fromWebApp } from '../support/from-web-app.js';
import { SESSION_COOKIE } from '../support/session-cookie.js';
import { startTestApp } from '../support/test-app.js';
import { testConfig } from '../support/test-config.js';
import { useTestDatabase } from './support/test-database.js';

const PASSWORD = 'correct horse battery';
const DAY_MS = 24 * 60 * 60 * 1000;

describe('AuthGuard with real sessions (ADR 0034)', () => {
  const database = useTestDatabase();
  let app: NestExpressApplication;
  let users = 0;

  beforeAll(async () => {
    app = await startTestApp(testConfig({ DATABASE_URL: database.runtimeUrl }));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  afterAll(async () => {
    await app.close();
  });

  /** The `Set-Cookie` header of the session: supertest types them all as one string. */
  function sessionSetCookie(response: Response): string | undefined {
    const cookies = response.headers['set-cookie'] as unknown as string[] | undefined;
    return cookies?.find((cookie) => cookie.startsWith(`${SESSION_COOKIE}=`));
  }

  /** Someone who has just signed in. */
  async function signedInUser(): Promise<{ id: string; cookie: string }> {
    users += 1;
    const email = `user-${users}@example.test`;
    const auth = app.get(BetterAuth, { strict: false });
    await auth.inLanguage('en', () =>
      auth.api.signUpEmail({ body: { email, password: PASSWORD, name: '' } }),
    );
    const id = await database.asRuntime({}, async (client) => {
      const { rows } = await client.query<{ id: string }>(
        'UPDATE "user" SET email_verified = true WHERE email = $1 RETURNING id',
        [email],
      );
      return rows[0]?.id ?? '';
    });
    const response = await fromWebApp(app)
      .post('/api/v1/auth/sign-in')
      .send({ email, password: PASSWORD, language: 'en' });
    return { id, cookie: sessionSetCookie(response)?.split(';')[0] ?? '' };
  }

  const getSession = (cookie: string) =>
    request(app.getHttpServer()).get('/api/probe/session').set('Cookie', cookie);

  /** The session of this user, as if it had been created and last used that long ago. */
  function ageSession(userId: string, { created, used }: { created: number; used: number }) {
    return database.asRuntime({}, (client) =>
      client.query(
        `UPDATE session SET created_at = now() - make_interval(secs => $2),
                            expires_at = now() - make_interval(secs => $3) + interval '7 days'
         WHERE user_id = $1`,
        [userId, created / 1000, used / 1000],
      ),
    );
  }

  async function countSessions(userId: string): Promise<number> {
    return database.asRuntime({}, async (client) => {
      const { rowCount } = await client.query('SELECT 1 FROM session WHERE user_id = $1', [userId]);
      return rowCount ?? 0;
    });
  }

  it('gives the controller the user of the session', async () => {
    const { id, cookie } = await signedInUser();

    const response = await getSession(cookie);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ userId: id });
    expect(response.headers).not.toHaveProperty('set-cookie');
  });

  it('never mixes the users of requests that arrive together', async () => {
    const people = [await signedInUser(), await signedInUser(), await signedInUser()];
    const requests = Array.from({ length: 5 }, () => people).flat();

    const responses = await Promise.all(requests.map(({ cookie }) => getSession(cookie)));

    expect(responses.map(({ body }) => body as unknown)).toEqual(
      requests.map(({ id }) => ({ userId: id })),
    );
  });

  it('extends the session and its cookie once a day', async () => {
    const { id, cookie } = await signedInUser();
    await ageSession(id, { created: 29 * DAY_MS, used: 2 * DAY_MS });

    const response = await getSession(cookie);

    expect(response.body).toEqual({ userId: id });
    expect(sessionSetCookie(response)).toContain('Max-Age=604800');
    expect((await getSession(cookie)).headers).not.toHaveProperty('set-cookie');
  });

  it.each([
    ['closes a session of 30 days, even used the day before', 30 * DAY_MS, DAY_MS],
    ['refuses a session not used for 7 days', 8 * DAY_MS, 7 * DAY_MS],
  ])('%s', async (_case, created, used) => {
    const { id, cookie } = await signedInUser();
    await ageSession(id, { created, used });

    const response = await getSession(cookie);

    expectProblem(response, 401, 'UNAUTHENTICATED');
    expect(sessionSetCookie(response)).toContain('Max-Age=0');
    expect(await countSessions(id)).toBe(0);
  });

  it('answers 401 when the session is closed while it is being extended', async () => {
    const { id, cookie } = await signedInUser();
    await ageSession(id, { created: 2 * DAY_MS, used: 2 * DAY_MS });
    // Another request deletes the session between its reading and its update, which finds no row.
    await database.asOwner({}, (client) =>
      client.query(`
        CREATE FUNCTION lose_session() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RETURN NULL; END $$;
        CREATE TRIGGER lose_session BEFORE UPDATE ON session FOR EACH ROW EXECUTE FUNCTION lose_session();
      `),
    );

    try {
      expectProblem(await getSession(cookie), 401, 'UNAUTHENTICATED');
    } finally {
      await database.asOwner({}, (client) => client.query('DROP FUNCTION lose_session CASCADE'));
    }
  });

  it('refuses the cookie of a session that was closed', async () => {
    const { cookie } = await signedInUser();
    await fromWebApp(app).post('/api/v1/auth/sign-out').set('Cookie', cookie);

    expectProblem(await getSession(cookie), 401, 'UNAUTHENTICATED');
  });
});
