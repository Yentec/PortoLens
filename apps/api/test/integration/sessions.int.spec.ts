import { createHash, createHmac } from 'node:crypto';

import { Logger } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import {
  BetterAuth,
  CLIENT_IP_HEADER,
} from '../../src/modules/identity/infrastructure/better-auth.js';
import { Mailer } from '../../src/modules/platform/application/mailer.js';
import type { RecordingMailer } from '../support/recording-mailer.js';
import { startTestApp } from '../support/test-app.js';
import { testConfig } from '../support/test-config.js';
import { useTestDatabase } from './support/test-database.js';

const PASSWORD = 'correct horse battery';
const DAY_MS = 24 * 60 * 60 * 1000;
const COOKIE = '__Host-portolens.session';

// Every path of Better Auth that touches a session, on the real tables and as app_runtime (ADR
// 0029): an upgrade must pass them. The routes have their own tests.
describe('sessions of Better Auth', () => {
  const database = useTestDatabase();
  let app: NestExpressApplication;
  let auth: BetterAuth;
  let mailer: RecordingMailer;
  let secret: string;
  let users = 0;

  beforeAll(async () => {
    // Better Auth reads this variable by itself: it must not replace AUTH_SECRET.
    vi.stubEnv('BETTER_AUTH_SECRETS', `9:${'another secret '.repeat(4)}`);
    const config = testConfig({ DATABASE_URL: database.runtimeUrl });
    secret = config.auth.secret;
    app = await startTestApp(config);
    auth = app.get(BetterAuth, { strict: false });
    mailer = app.get<RecordingMailer>(Mailer, { strict: false });
  });

  afterAll(async () => {
    vi.unstubAllEnvs();
    await app.close();
  });

  /** The token of the last email, as the page opened by its link reads it. */
  function emailedToken(): string {
    const link = /^http\S+$/m.exec(mailer.sent.at(-1)?.text ?? '')?.[0] ?? '';
    return new URLSearchParams(new URL(link).hash.slice(1)).get('token') ?? '';
  }

  async function signUp(): Promise<string> {
    users += 1;
    const email = `user-${users}@example.test`;
    await auth.inLanguage('en', () =>
      auth.api.signUpEmail({ body: { email, password: PASSWORD, name: '' } }),
    );
    await auth.verifyEmail(emailedToken(), PASSWORD);
    return email;
  }

  /** Signs in and returns the `Set-Cookie` header with the headers of the next requests. */
  async function signIn(email: string, password = PASSWORD) {
    const { headers } = await auth.api.signInEmail({
      body: { email, password },
      headers: new Headers({ [CLIENT_IP_HEADER]: '192.0.2.7', 'x-forwarded-for': '203.0.113.9' }),
      returnHeaders: true,
    });
    const setCookie = headers.get('set-cookie') ?? '';
    const [cookie = ''] = setCookie.split(';');
    // `<token>.<signature>`, percent-encoded.
    const [token = ''] = decodeURIComponent(cookie.slice(`${COOKIE}=`.length)).split('.');
    return { setCookie, token, requestHeaders: new Headers({ cookie }) };
  }

  interface SessionRow {
    readonly token: string;
    readonly ip_address: string | null;
    readonly created_at: Date;
    readonly expires_at: Date;
  }

  function sessionsOf(email: string): Promise<SessionRow[]> {
    return database.asRuntime({}, async (client) => {
      const { rows } = await client.query<SessionRow>(
        `SELECT s.token, s.ip_address, s.created_at, s.expires_at
         FROM session s JOIN "user" u ON u.id = s.user_id WHERE u.email = $1`,
        [email],
      );
      return rows;
    });
  }

  it('sign-in stores the hash of the token, and the address that our routes give', async () => {
    const email = await signUp();
    const { token } = await signIn(email);

    expect(token).toHaveLength(32);
    const [session, ...others] = await sessionsOf(email);
    expect(others).toEqual([]);
    expect(session?.token).toBe(createHash('sha256').update(token).digest('base64url'));
    expect(session?.ip_address).toBe('192.0.2.7');
    const lifetime = Number(session?.expires_at) - Number(session?.created_at);
    expect(Math.round(lifetime / DAY_MS)).toBe(7);
  });

  it('sign-in sets one __Host- cookie, for 7 days', async () => {
    const { setCookie } = await signIn(await signUp());

    const [pair, ...attributes] = setCookie.split('; ');
    expect(pair).toMatch(/^__Host-portolens\.session=[^,]+$/);
    expect(attributes.sort()).toEqual([
      'HttpOnly',
      'Max-Age=604800',
      'Path=/',
      'SameSite=Lax',
      'Secure',
    ]);
  });

  it('the cookie is signed with AUTH_SECRET', async () => {
    const { token, requestHeaders } = await signIn(await signUp());

    const signature = createHmac('sha256', secret).update(token).digest('base64');
    expect(requestHeaders.get('cookie')).toBe(
      `${COOKIE}=${encodeURIComponent(`${token}.${signature}`)}`,
    );
  });

  it('a cookie opens its session; a changed one, or the stored hash, opens nothing', async () => {
    const email = await signUp();
    const { token, requestHeaders } = await signIn(email);
    const read = (cookie: string) =>
      auth.api.getSession({ headers: new Headers({ cookie: `${COOKIE}=${cookie}` }) });

    const session = await auth.api.getSession({ headers: requestHeaders });
    expect(session?.user.email).toBe(email);

    const signature = decodeURIComponent(requestHeaders.get('cookie') ?? '')
      .split('.')
      .at(-1);
    const [stored] = await sessionsOf(email);
    expect(await read(token)).toBeNull();
    expect(await read(encodeURIComponent(`${token.slice(0, -1)}_.${signature}`))).toBeNull();
    expect(await read(encodeURIComponent(`${stored?.token}.${signature}`))).toBeNull();
  });

  it('reading a session renews it once a day, and keeps its creation date', async () => {
    const email = await signUp();
    const { requestHeaders } = await signIn(email);
    const read = () => auth.api.getSession({ headers: requestHeaders, returnHeaders: true });

    expect((await read()).headers.get('set-cookie')).toBeNull();

    // As if it had been used for the last time two days ago.
    await database.asRuntime({}, (client) =>
      client.query(
        `UPDATE session SET created_at = created_at - interval '2 days',
                            expires_at = expires_at - interval '2 days'
         WHERE user_id = (SELECT id FROM "user" WHERE email = $1)`,
        [email],
      ),
    );
    const [before] = await sessionsOf(email);
    const { headers, response } = await read();
    const [after] = await sessionsOf(email);

    expect(response?.user.email).toBe(email);
    expect(headers.get('set-cookie')).toContain('Max-Age=604800');
    expect(headers.get('set-cookie')?.split(';')[0]).toBe(requestHeaders.get('cookie'));
    expect(after?.created_at).toEqual(before?.created_at);
    expect(Number(after?.expires_at)).toBeGreaterThan(Date.now() + 6.9 * DAY_MS);
  });

  it('signing out deletes this session and no other', async () => {
    const email = await signUp();
    const first = await signIn(email);
    const second = await signIn(email);

    await auth.api.signOut({ headers: first.requestHeaders });

    expect(await auth.api.getSession({ headers: first.requestHeaders })).toBeNull();
    expect(await auth.api.getSession({ headers: second.requestHeaders })).not.toBeNull();
    expect(await sessionsOf(email)).toHaveLength(1);
  });

  it('a new password deletes every session of the user, and of no one else', async () => {
    const email = await signUp();
    const other = await signIn(await signUp());
    const { requestHeaders } = await signIn(email);
    await signIn(email);

    await auth.inLanguage('fr', () => auth.api.requestPasswordReset({ body: { email } }));
    expect(mailer.sent.at(-1)).toMatchObject({ kind: 'reset-password', to: email });
    expect(mailer.sent.at(-1)?.subject).toBe('Choisissez un nouveau mot de passe');
    const newPassword = 'another battery staple';
    const token = emailedToken();
    await auth.inLanguage('fr', () => auth.api.resetPassword({ body: { token, newPassword } }));

    expect(await sessionsOf(email)).toEqual([]);
    expect(await auth.api.getSession({ headers: requestHeaders })).toBeNull();
    expect(await auth.api.getSession({ headers: other.requestHeaders })).not.toBeNull();
    const warnings = vi.spyOn(Logger.prototype, 'warn').mockReturnValue(undefined);
    await expect(signIn(email)).rejects.toMatchObject({
      body: { code: 'INVALID_EMAIL_OR_PASSWORD' },
    });
    expect((await signIn(email, newPassword)).token).toHaveLength(32);
    expect(warnings.mock.calls.map(([line]) => line as unknown)).toEqual(['Invalid password']);
  });

  it('the links of the emails work for one hour, as the emails say', async () => {
    const email = await signUp();
    const verification = mailer.sent.at(-1)?.kind === 'verify-email' ? emailedToken() : '';
    const payload = Buffer.from(verification.split('.')[1] ?? '', 'base64url').toString();
    const { iat, exp } = JSON.parse(payload) as { iat: number; exp: number };
    expect(exp - iat).toBe(3_600);

    await auth.inLanguage('en', () => auth.api.requestPasswordReset({ body: { email } }));
    const { rows } = await database.asRuntime({}, (client) =>
      client.query<{ seconds: number }>(
        `SELECT extract(epoch FROM expires_at - created_at)::float AS seconds FROM verification
         WHERE value = (SELECT id::text FROM "user" WHERE email = $1)`,
        [email],
      ),
    );
    expect(rows).toHaveLength(1);
    expect(Math.round(rows[0]?.seconds ?? 0)).toBe(3_600);
  });

  it('an email without a language is not sent, and the logs tell it', async () => {
    const email = await signUp();
    const sent = mailer.sent.length;
    const errors = vi.spyOn(Logger.prototype, 'error').mockReturnValue(undefined);

    // Better Auth keeps the error for its logger, and answers as usual.
    await auth.api.requestPasswordReset({ body: { email } });

    expect(mailer.sent).toHaveLength(sent);
    expect(errors.mock.calls.map(([line]) => line as unknown)).toEqual([
      'Failed to run background task: - NoEmailLanguageError',
    ]);
  });
});
