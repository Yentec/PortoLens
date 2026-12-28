import { setTimeout as sleep } from 'node:timers/promises';

import { Injectable, Logger } from '@nestjs/common';
import { isAPIError } from 'better-auth/api';

import { AuthDatabase } from '../../platform/application/auth-database.js';
import { DatabaseUnavailableError } from '../../platform/application/database-unavailable.error.js';
import { describeError } from '../../platform/application/describe-error.js';
import {
  Authentication,
  type AuthenticationClient,
  type Credentials,
  type SessionCookies,
} from '../application/authentication.js';
import {
  EmailNotVerifiedError,
  InvalidCredentialsError,
} from '../application/authentication-errors.js';
import { BetterAuth, CLIENT_IP_HEADER } from './better-auth.js';

/**
 * How long a refused sign-in takes at least. A password is hashed for an unknown address too, but
 * a few milliseconds of difference remain, which many requests could measure (ADR 0033).
 */
export const FAILED_SIGN_IN_MS = 300;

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
  ) {
    super();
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
      await sleep(Math.max(0, start + FAILED_SIGN_IN_MS - performance.now()));
      throw this.translate(error);
    }
  }

  async signOut({ cookie }: AuthenticationClient): Promise<SessionCookies> {
    const headers = new Headers(cookie === undefined ? {} : { cookie });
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
    const code = isAPIError(error) ? error.body?.code : undefined;
    if (code === 'INVALID_EMAIL_OR_PASSWORD') {
      return new InvalidCredentialsError();
    }
    if (code === 'EMAIL_NOT_VERIFIED') {
      return new EmailNotVerifiedError();
    }
    return error;
  }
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
