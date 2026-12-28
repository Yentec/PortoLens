import { AsyncLocalStorage } from 'node:async_hooks';

import { Injectable, Logger } from '@nestjs/common';
import type { Language } from '@portolens/contracts';
import { prismaAdapter } from 'better-auth/adapters/prisma';
import { betterAuth, type BetterAuthOptions } from 'better-auth/minimal';

import { AppConfig } from '../../../config/app-config.js';
import { AuthDatabase } from '../../platform/application/auth-database.js';
import { IdGenerator } from '../../platform/application/id-generator.js';
import { AccountEmails, EMAIL_LINK_LIFETIME_SECONDS } from '../application/account-emails.js';
import { betterAuthLogger } from './better-auth-logger.js';
import { hashSessionTokens } from './hash-session-tokens.js';
import { hashPassword, verifyPassword } from './password-hash.js';

const MINUTE = 60;
const DAY = 24 * 60 * MINUTE;

/**
 * The only header from which Better Auth reads the address of the client. Our routes set it, from
 * the address of the connection; what a client sends under this name is never passed on (ADR 0029).
 */
export const CLIENT_IP_HEADER = 'x-portolens-client-ip';

/** `__Host-`: a browser only accepts it with `Secure`, `Path=/` and no `Domain` (ADR 0013). */
const COOKIE_PREFIX = '__Host-portolens';

/**
 * Better Auth, configured once (ADR 0029, ADR 0032). Its HTTP handler is never mounted: our routes
 * call `api`, and choose what they pass and what they answer.
 */
@Injectable()
export class BetterAuth {
  readonly api: ReturnType<typeof betterAuth<BetterAuthOptions>>['api'];

  private readonly languages = new AsyncLocalStorage<Language>();

  constructor(config: AppConfig, database: AuthDatabase, ids: IdGenerator, emails: AccountEmails) {
    const storedInDatabase = prismaAdapter(database.client, {
      provider: 'postgresql',
      transaction: true,
    });
    const options: BetterAuthOptions = {
      appName: 'Portolens',
      baseURL: config.appOrigin,
      // Not `secret`: an environment variable of Better Auth, BETTER_AUTH_SECRETS, would replace it.
      secrets: [{ version: 1, value: config.auth.secret }],
      database: (resolved: BetterAuthOptions) => hashSessionTokens(storedInDatabase(resolved)),
      account: { modelName: 'authAccount' },
      verification: { storeIdentifier: 'hashed' },
      emailAndPassword: {
        enabled: true,
        requireEmailVerification: true,
        autoSignIn: false,
        minPasswordLength: 12,
        maxPasswordLength: 128,
        password: {
          hash: hashPassword,
          verify: ({ password, hash }) => verifyPassword(password, hash),
        },
        resetPasswordTokenExpiresIn: EMAIL_LINK_LIFETIME_SECONDS,
        revokeSessionsOnPasswordReset: true,
        sendResetPassword: async ({ user, token }) => {
          emails.sendPasswordReset({ to: user.email, language: this.language(), token });
          return Promise.resolve();
        },
      },
      emailVerification: {
        expiresIn: EMAIL_LINK_LIFETIME_SECONDS,
        sendOnSignUp: true,
        // Only after the right password: nobody else can make us write to this address.
        sendOnSignIn: true,
        sendVerificationEmail: async ({ user, token }) => {
          emails.sendVerification({ to: user.email, language: this.language(), token });
          return Promise.resolve();
        },
      },
      session: {
        // Sliding, renewed at most once a day. The 30 days absolute are checked by the AuthGuard.
        expiresIn: 7 * DAY,
        updateAge: DAY,
        // How long a sign-in counts as recent, for the sensitive actions (ADR 0013).
        freshAge: 10 * MINUTE,
        // A revoked session must stop working at once.
        cookieCache: { enabled: false },
      },
      advanced: {
        // It would add __Secure- before __Host-, which then means nothing.
        useSecureCookies: false,
        cookiePrefix: COOKIE_PREFIX,
        cookies: { session_token: { name: `${COOKIE_PREFIX}.session` } },
        defaultCookieAttributes: { secure: true, httpOnly: true, sameSite: 'lax', path: '/' },
        database: { generateId: () => ids.next() },
        ipAddress: { ipAddressHeaders: [CLIENT_IP_HEADER] },
      },
      // Our throttler limits every route (ADR 0026).
      rateLimit: { enabled: false },
      telemetry: { enabled: false },
      logger: betterAuthLogger(new Logger(BetterAuth.name)),
    };
    this.api = betterAuth(options).api;
  }

  /** Runs a call of `api` that may send an email, in the language of the request. */
  inLanguage<T>(language: Language, call: () => Promise<T>): Promise<T> {
    return this.languages.run(language, call);
  }

  private language(): Language {
    const language = this.languages.getStore();
    if (language === undefined) {
      throw new NoEmailLanguageError();
    }
    return language;
  }
}

/** A call that sends an email ran outside of `inLanguage`: a bug. Better Auth logs it and goes on. */
export class NoEmailLanguageError extends Error {
  override readonly name = 'NoEmailLanguageError';

  constructor() {
    super('No language is set for the email of this call.');
  }
}
