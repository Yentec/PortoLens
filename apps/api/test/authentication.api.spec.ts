import { Logger } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { expectProblem } from './support/expect-problem.js';
import { fromWebApp } from './support/from-web-app.js';
import { sessionCookie } from './support/session-cookie.js';
import { type SilentPostgres, startSilentPostgres } from './support/silent-postgres.js';
import { BREACHED_PASSWORD, startTestApp } from './support/test-app.js';
import { testConfig } from './support/test-config.js';

const CREDENTIALS = { email: 'user@example.test', password: 'password-SENTINEL', language: 'en' };

// Without a database. The nominal cases need one (test/integration/authentication.int.spec.ts).
describe('authentication routes without a working database (ADR 0033)', () => {
  let app: NestExpressApplication;
  let postgres: SilentPostgres | undefined;
  let logged: string[];

  beforeEach(() => {
    logged = [];
    const log = (...line: unknown[]) => {
      logged.push(line.join(' '));
    };
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(log);
    vi.spyOn(Logger.prototype, 'error').mockImplementation(log);
  });

  afterEach(async () => {
    // The server first: closing its sockets ends the queries that the pool still waits for.
    await postgres?.close();
    postgres = undefined;
    await app.close();
  });

  const post = (path: string) => fromWebApp(app).post(`/api/v1/auth/${path}`);

  it('refuses a breached password before looking for the account', async () => {
    app = await startTestApp();

    const response = await post('sign-up').send({ ...CREDENTIALS, password: BREACHED_PASSWORD });

    // Not 503: the answer cannot depend on the account.
    expectProblem(response, 422, 'PASSWORD_BREACHED');
  });

  it('refuses a breached new password before using the link', async () => {
    app = await startTestApp();

    const response = await post('reset-password').send({
      token: 'any',
      password: BREACHED_PASSWORD,
      language: 'en',
    });

    expectProblem(response, 422, 'PASSWORD_BREACHED');
  });

  it.each([
    ['forgot-password', { email: CREDENTIALS.email, language: 'en' }],
    ['reset-password', { token: 'token-SENTINEL', password: 'password-SENTINEL', language: 'en' }],
  ])('%s answers 503, and logs neither the address nor what is secret', async (path, body) => {
    app = await startTestApp();

    expectProblem(await post(path).send(body), 503, 'SERVICE_UNAVAILABLE');
    expect(logged).toEqual(['The database does not answer: PrismaClientKnownRequestError (P1001)']);
  });

  it('sign-up answers 503, and logs neither the address nor the password', async () => {
    app = await startTestApp();

    expectProblem(await post('sign-up').send(CREDENTIALS), 503, 'SERVICE_UNAVAILABLE');
    expect(logged).toEqual(['The database does not answer: PrismaClientKnownRequestError (P1001)']);
  });

  it.each(['silent', 'accepted'] as const)(
    'sign-up answers 503 when the database stops answering (login: %s)',
    async (login) => {
      postgres = await startSilentPostgres({ login });
      app = await startTestApp(testConfig({ DATABASE_URL: postgres.url }));

      expectProblem(await post('sign-up').send(CREDENTIALS), 503, 'SERVICE_UNAVAILABLE');
    },
  );

  it('refuses a token that is not ours without the database', async () => {
    app = await startTestApp();

    const response = await post('verify-email').send({ token: 'a.b.c', password: 'any' });

    expectProblem(response, 422, 'VERIFICATION_TOKEN_INVALID');
  });

  it('refuses an invalid sign-in before looking for the account', async () => {
    app = await startTestApp();

    const response = await post('sign-in').send({ ...CREDENTIALS, email: 'user', role: 'admin' });

    expectProblem(response, 400, 'VALIDATION_FAILED');
    expect((response.body as { errors: unknown }).errors).toEqual([
      { path: ['email'], code: 'invalid_format' },
      { path: ['role'], code: 'unrecognized_keys' },
    ]);
  });

  it('sign-in answers 503, and logs neither the address nor the password', async () => {
    app = await startTestApp();

    const response = await post('sign-in').send(CREDENTIALS);

    expectProblem(response, 503, 'SERVICE_UNAVAILABLE');
    expect(response.headers).not.toHaveProperty('set-cookie');
    expect(logged).toEqual(['The database does not answer: PrismaClientKnownRequestError (P1001)']);
  });

  it('sign-in answers 503 when the database accepts connections but not the login', async () => {
    postgres = await startSilentPostgres({ login: 'silent' });
    app = await startTestApp(testConfig({ DATABASE_URL: postgres.url }));

    expectProblem(await post('sign-in').send(CREDENTIALS), 503, 'SERVICE_UNAVAILABLE');
  });

  it('sign-out answers 503 rather than a success while the session may be open', async () => {
    const config = testConfig();
    app = await startTestApp(config);

    const response = await post('sign-out').set('Cookie', sessionCookie('any', config.auth.secret));

    expectProblem(response, 503, 'SERVICE_UNAVAILABLE');
    // The browser keeps its cookie: the user can try again.
    expect(response.headers).not.toHaveProperty('set-cookie');
  });

  it.each([
    ['without a cookie', undefined],
    ['with a cookie that is not ours', sessionCookie('any', 'another secret')],
  ])('sign-out %s succeeds without the database', async (_case, cookie) => {
    app = await startTestApp();
    const signOut = post('sign-out');

    const response = await (cookie === undefined ? signOut : signOut.set('Cookie', cookie));

    expect(response.status).toBe(204);
    expect(logged).toEqual([]);
  });
});
