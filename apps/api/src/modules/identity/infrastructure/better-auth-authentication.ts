import { setTimeout as sleep } from 'node:timers/promises';

import { Injectable, Logger } from '@nestjs/common';
import { isAPIError } from 'better-auth/api';
import { z } from 'zod';

import { AuthDatabase } from '../../platform/application/auth-database.js';
import { Clock } from '../../platform/application/clock.js';
import { DatabaseUnavailableError } from '../../platform/application/database-unavailable.error.js';
import { describeError } from '../../platform/application/describe-error.js';
import {
  Authentication,
  type AuthenticationClient,
  type Credentials,
  type EmailConfirmation,
  type ForgottenPassword,
  type Identity,
  type NewPassword,
  type SessionCookies,
} from '../application/authentication.js';
import {
  EmailNotVerifiedError,
  InvalidCredentialsError,
  PasswordBreachedError,
  ResetTokenInvalidError,
  VerificationTokenInvalidError,
} from '../application/authentication-errors.js';
import { BreachedPasswords } from '../application/breached-passwords.js';
import { BetterAuth, CLIENT_IP_HEADER } from './better-auth.js';

/**
 * How long a sign-up, a forgotten password and a refused sign-in take at least. Better Auth does the
 * same work whether the address has an account or not, but a few milliseconds of difference remain,
 * which many requests could measure (ADR 0033).
 */
const MINIMUM_DURATION_MS = 300;

/** Better Auth only knows a sliding lifetime: a session used every week would never end (ADR 0013). */
const SESSION_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

/** With a status 401: the session was closed while Better Auth was extending it. */
const FAILED_TO_GET_SESSION = 'FAILED_TO_GET_SESSION';

/** Two sign-ups with one new address at the same time: the second one cannot create the account. */
const FAILED_TO_CREATE_USER = 'FAILED_TO_CREATE_USER';

const TOKEN_REFUSED: ReadonlySet<unknown> = new Set([
  'INVALID_TOKEN',
  'TOKEN_EXPIRED',
  // Deleted since the email was sent.
  'USER_NOT_FOUND',
]);

/** Browsers send about 100 characters. The header may hold up to 16 kB, stored with each session. */
const USER_AGENT_MAX_LENGTH = 512;

/** The session survived its sign-out: a bug. Better Auth logs why, and answers a success. */
export class SessionStillOpenError extends Error {
  override readonly name = 'SessionStillOpenError';

  constructor() {
    super('The session is still open after its sign-out.');
  }
}

/** The only code, with `BetterAuth`, that knows how Better Auth answers (ADR 0029, ADR 0033). */
@Injectable()
export class BetterAuthAuthentication extends Authentication {
  private readonly logger = new Logger(BetterAuthAuthentication.name);

  constructor(
    private readonly auth: BetterAuth,
    private readonly database: AuthDatabase,
    private readonly breachedPasswords: BreachedPasswords,
    private readonly clock: Clock,
  ) {
    super();
  }

  async signUp({ email, password, language }: Credentials): Promise<void> {
    const start = performance.now();
    const create = () =>
      this.auth.inLanguage(language, () =>
        // No name: Portolens does not ask for one (ADR 0030).
        this.auth.api.signUpEmail({ body: { email, password, name: '' } }),
      );
    try {
      // Before looking for the account, so that this answer says nothing about it either.
      if (await this.breachedPasswords.includes(password)) {
        throw new PasswordBreachedError();
      }
      await create().catch(async (error: unknown) => {
        if (codeOf(error) !== FAILED_TO_CREATE_USER) {
          throw error;
        }
        // Once: the account now exists and is found, or the failure is a real one.
        await create();
      });
    } catch (error) {
      throw this.translate(error);
    } finally {
      await untilMinimumDuration(start);
    }
  }

  async confirmEmail(
    { token, password }: EmailConfirmation,
    client: AuthenticationClient,
  ): Promise<SessionCookies> {
    try {
      await this.auth.verifyEmail(token, password);
      const { headers } = await this.auth.api.signInEmail({
        body: { email: emailOf(token), password },
        headers: connectionHeaders(client),
        returnHeaders: true,
      });
      return headers.getSetCookie();
    } catch (error) {
      throw this.translate(error);
    }
  }

  async forgotPassword({ email, language }: ForgottenPassword): Promise<void> {
    const start = performance.now();
    try {
      await this.auth.inLanguage(language, () =>
        this.auth.api.requestPasswordReset({ body: { email } }),
      );
    } catch (error) {
      throw this.translate(error);
    } finally {
      await untilMinimumDuration(start);
    }
  }

  async resetPassword({ token, password, language }: NewPassword): Promise<void> {
    // Before the link is used: the user can choose another password with the same one.
    if (await this.breachedPasswords.includes(password)) {
      throw new PasswordBreachedError();
    }
    try {
      await this.auth.inLanguage(language, () =>
        this.auth.api.resetPassword({ body: { token, newPassword: password } }),
      );
    } catch (error) {
      if (TOKEN_REFUSED.has(codeOf(error))) {
        throw new ResetTokenInvalidError();
      }
      throw this.translate(error);
    }
  }

  async signIn(
    { email, password, language }: Credentials,
    client: AuthenticationClient,
  ): Promise<SessionCookies> {
    const start = performance.now();
    try {
      const { headers } = await this.auth.inLanguage(language, () =>
        this.auth.api.signInEmail({
          body: { email, password },
          headers: connectionHeaders(client),
          returnHeaders: true,
        }),
      );
      return headers.getSetCookie();
    } catch (error) {
      await untilMinimumDuration(start);
      throw this.translate(error);
    }
  }

  async identify(client: AuthenticationClient): Promise<Identity> {
    const { response, headers } = await this.readSession(client);
    if (response === null) {
      return { userId: undefined, cookies: headers.getSetCookie() };
    }
    if (this.clock.now().getTime() - response.session.createdAt.getTime() >= SESSION_MAX_AGE_MS) {
      return { userId: undefined, cookies: await this.signOut(client) };
    }
    return { userId: response.user.id, cookies: headers.getSetCookie() };
  }

  private async readSession(client: AuthenticationClient) {
    try {
      return await this.auth.api.getSession({ headers: cookieHeader(client), returnHeaders: true });
    } catch (error) {
      if (
        isAPIError(error) &&
        error.statusCode === 401 &&
        codeOf(error) === FAILED_TO_GET_SESSION
      ) {
        return { response: null, headers: new Headers() };
      }
      throw this.translate(error);
    }
  }

  async signOut(client: AuthenticationClient): Promise<SessionCookies> {
    const headers = cookieHeader(client);
    try {
      const signedOut = await this.auth.api.signOut({ headers, returnHeaders: true });
      // Better Auth answers the same when it could not delete the session.
      const session = await this.auth.api.getSession({ headers, query: { disableRefresh: true } });
      if (session !== null) {
        throw new SessionStillOpenError();
      }
      return signedOut.headers.getSetCookie();
    } catch (error) {
      throw this.translate(error);
    }
  }

  /** What Better Auth throws, as an error of ours. Unchanged when unknown: a bug, so a 500. */
  private translate(error: unknown): unknown {
    if (this.database.isOutage(error)) {
      this.logger.warn(`The database does not answer: ${describeError(error).summary}`);
      return new DatabaseUnavailableError();
    }
    const code = codeOf(error);
    if (code === 'INVALID_EMAIL_OR_PASSWORD') {
      return new InvalidCredentialsError();
    }
    if (code === 'EMAIL_NOT_VERIFIED') {
      return new EmailNotVerifiedError();
    }
    if (TOKEN_REFUSED.has(code)) {
      return new VerificationTokenInvalidError();
    }
    return error;
  }
}

function cookieHeader({ cookie }: AuthenticationClient): Headers {
  return new Headers(cookie === undefined ? {} : { cookie });
}

function codeOf(error: unknown): string | undefined {
  return isAPIError(error) ? error.body?.code : undefined;
}

async function untilMinimumDuration(start: number): Promise<void> {
  await sleep(Math.max(0, start + MINIMUM_DURATION_MS - performance.now()));
}

const tokenPayloadSchema = z.object({ email: z.string() });

/** The address of a verification token (a JWT) that Better Auth has just accepted. */
function emailOf(token: string): string {
  const payload = Buffer.from(token.split('.')[1] ?? '', 'base64url').toString();
  return tokenPayloadSchema.parse(JSON.parse(payload)).email;
}

/**
 * What a new session remembers of its client. Built from scratch: no header of the request reaches
 * Better Auth by accident (ADR 0029).
 */
function connectionHeaders({ address, userAgent }: AuthenticationClient): Headers {
  const headers = new Headers();
  if (address !== undefined) {
    headers.set(CLIENT_IP_HEADER, address);
  }
  if (userAgent !== undefined) {
    headers.set('user-agent', userAgent.slice(0, USER_AGENT_MAX_LENGTH));
  }
  return headers;
}
