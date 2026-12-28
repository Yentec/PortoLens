import { AsyncLocalStorage } from 'node:async_hooks';

import { Injectable, Logger } from '@nestjs/common';
import { type Language, PASSWORD_LENGTH } from '@portolens/contracts';
import { prismaAdapter } from 'better-auth/adapters/prisma';
import { createEmailVerificationToken } from 'better-auth/api';
import { betterAuth, type BetterAuthOptions } from 'better-auth/minimal';

import { AppConfig } from '../../../config/app-config.js';
import { AuthDatabase } from '../../platform/application/auth-database.js';
import { IdGenerator } from '../../platform/application/id-generator.js';
import { AccountEmails, EMAIL_LINK_LIFETIME_SECONDS } from '../application/account-emails.js';
import { InvalidCredentialsError } from '../application/authentication-errors.js';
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

  /** The password given with the token of an email (see `verifyEmail`). */
  private readonly passwords = new AsyncLocalStorage<string>();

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
        minPasswordLength: PASSWORD_LENGTH.min,
        maxPasswordLength: PASSWORD_LENGTH.max,
        password: {
          hash: hashPassword,
          verify: ({ password, hash }) => verifyPassword(password, hash),
        },
        onExistingUserSignUp: async ({ user }) => {
          const recipient = { to: user.email, language: this.language() };
          if (user.emailVerified) {
            emails.sendAccountExists(recipient);
            return;
          }
          // Not `api.sendVerificationEmail`: it takes 500 ms, which would tell that the account exists.
          const token = await createEmailVerificationToken(
            config.auth.secret,
            user.email,
            undefined,
            EMAIL_LINK_LIFETIME_SECONDS,
            { userId: user.id },
          );
          emails.sendVerification({ ...recipient, token });
        },
        resetPasswordTokenExpiresIn: EMAIL_LINK_LIFETIME_SECONDS,
        revokeSessionsOnPasswordReset: true,
        sendResetPassword: async ({ user, token }) => {
          emails.sendPasswordReset({ to: user.email, language: this.language(), token });
          return Promise.resolve();
        },
        // Runs once the new password is committed. The email first: it must leave whatever follows.
        onPasswordReset: async ({ user }) => {
          emails.sendPasswordChanged({ to: user.email, language: this.language() });
          await acceptAddressOfReset(database, user.id);
        },
      },
      emailVerification: {
        expiresIn: EMAIL_LINK_LIFETIME_SECONDS,
        sendOnSignUp: true,
        // Only after the right password.
        sendOnSignIn: true,
        sendVerificationEmail: async ({ user, token }) => {
          emails.sendVerification({ to: user.email, language: this.language(), token });
          return Promise.resolve();
        },
        // Runs once the token is checked and before the address is confirmed.
        beforeEmailVerification: (user) => this.checkPassword(database, user.id),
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

  /**
   * `api.verifyEmail`, for whoever also knows the password of the account. Called without this method,
   * it throws: a link alone never confirms an address (ADR 0033).
   *
   * An address already confirmed is not checked again: signing in then checks the password.
   *
   * @throws InvalidCredentialsError
   */
  async verifyEmail(token: string, password: string): Promise<void> {
    await this.passwords.run(password, () => this.api.verifyEmail({ query: { token } }));
  }

  private async checkPassword(database: AuthDatabase, userId: string): Promise<void> {
    const password = this.passwords.getStore();
    if (password === undefined) {
      throw new NoPasswordError();
    }
    const account = await database.client.authAccount.findFirst({
      where: { userId, providerId: 'credential' },
      select: { password: true },
    });
    const hash = account?.password ?? null;
    if (hash === null || !(await verifyPassword(password, hash))) {
      throw new InvalidCredentialsError();
    }
  }

  private language(): Language {
    const language = this.languages.getStore();
    if (language === undefined) {
      throw new NoEmailLanguageError();
    }
    return language;
  }
}

/**
 * What a new password chosen from an emailed link also means (ADR 0033): the address is confirmed,
 * since the link was received there, and the other links of the user must not work any more. Better
 * Auth does neither.
 */
async function acceptAddressOfReset({ client }: AuthDatabase, userId: string): Promise<void> {
  await client.$transaction(async (tables) => {
    await tables.user.update({ where: { id: userId }, data: { emailVerified: true } });
    // The user id is the value of these links only (ADR 0030).
    await tables.verification.deleteMany({ where: { value: userId } });
  });
}

/** `api.verifyEmail` was called without `BetterAuth.verifyEmail`: a bug. */
export class NoPasswordError extends Error {
  override readonly name = 'NoPasswordError';

  constructor() {
    super('An address cannot be confirmed without the password of its account.');
  }
}

/** A call that sends an email ran outside of `inLanguage`: a bug. Better Auth logs it and goes on. */
export class NoEmailLanguageError extends Error {
  override readonly name = 'NoEmailLanguageError';

  constructor() {
    super('No language is set for the email of this call.');
  }
}
