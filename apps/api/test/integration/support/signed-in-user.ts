import { randomUUID } from 'node:crypto';

import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Response } from 'supertest';

import { BetterAuth } from '../../../src/modules/identity/infrastructure/better-auth.js';
import { fromWebApp } from '../../support/from-web-app.js';
import { SESSION_COOKIE } from '../../support/session-cookie.js';
import type { TestDatabase } from './test-database.js';

const PASSWORD = 'correct horse battery';

export interface SignedInUser {
  readonly id: string;
  readonly email: string;
  /** Value of the `Cookie` header. */
  readonly cookie: string;
}

/** The `Set-Cookie` header of the session: supertest types them all as one string. */
export function sessionSetCookie(response: Response): string | undefined {
  const cookies = response.headers['set-cookie'] as unknown as string[] | undefined;
  return cookies?.find((cookie) => cookie.startsWith(`${SESSION_COOKIE}=`));
}

/** Someone new, whose address is confirmed, and who has just signed in through the API. */
export async function signInNewUser(
  app: NestExpressApplication,
  database: TestDatabase,
): Promise<SignedInUser> {
  const email = `${randomUUID()}@example.test`;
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
  return { id, email, cookie: sessionSetCookie(response)?.split(';')[0] ?? '' };
}

export interface WorkspaceOwner extends SignedInUser {
  readonly workspaceId: string;
}

/** The same, with a workspace of their own: it starts with the categories "Expenses" and "Income". */
export async function signInNewOwner(
  app: NestExpressApplication,
  database: TestDatabase,
  timezone = 'Europe/Paris',
): Promise<WorkspaceOwner> {
  const user = await signInNewUser(app, database);
  const response = await fromWebApp(app)
    .post('/api/v1/workspaces')
    .set('Cookie', user.cookie)
    .send({ name: 'Household', timezone, language: 'en' });
  return { ...user, workspaceId: (response.body as { id: string }).id };
}
