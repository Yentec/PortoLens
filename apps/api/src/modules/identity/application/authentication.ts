import type { Language } from '@portolens/contracts';

/** What the API knows of the client that sends a request, never what the client says it is. */
export interface AuthenticationClient {
  /** Address of the connection. Undefined once the client is gone. */
  readonly address: string | undefined;
  /** As received: only shown to the user among their sessions. */
  readonly userAgent: string | undefined;
  /** The `Cookie` header, which may hold a session. */
  readonly cookie: string | undefined;
}

export interface Credentials {
  readonly email: string;
  readonly password: string;
  /** Language of the email that the request may send. */
  readonly language: Language;
}

export interface EmailConfirmation {
  /** From the link of the email. */
  readonly token: string;
  readonly password: string;
}

export interface ForgottenPassword {
  readonly email: string;
  /** Language of the email that holds the link. */
  readonly language: Language;
}

export interface NewPassword {
  /** From the link of the email. */
  readonly token: string;
  readonly password: string;
  /** Language of the email that tells the change. */
  readonly language: Language;
}

/** Values of the `Set-Cookie` headers to return to the client: they open or close its session. */
export type SessionCookies = readonly string[];

/** Who sends a request, as far as its cookie tells. */
export interface Identity {
  /** Undefined without a valid session. */
  readonly userId: string | undefined;
  /** To return in any case: the session was extended, or its cookie is of no use any more. */
  readonly cookies: SessionCookies;
}

/**
 * Signs people up, in and out (ADR 0033). The HTTP layer only knows this port and the errors below; what
 * the authentication library answers never goes further than its implementation (ADR 0029).
 * Never `import type` it: decorator metadata needs the runtime class.
 */
export abstract class Authentication {
  /**
   * Creates an account, which works once its address is confirmed.
   *
   * An address that already has an account keeps it unchanged, password included. **The caller cannot
   * tell**, not even by the time it takes: only the email says it, to the owner of the address.
   *
   * @throws PasswordBreachedError
   * @throws DatabaseUnavailableError
   */
  abstract signUp(credentials: Credentials): Promise<void>;

  /**
   * Confirms the address of an account and opens a session. The link may be used again.
   *
   * The password is required because someone else may have created the account with this address: the
   * link alone would then confirm it for them (ADR 0033).
   *
   * @throws VerificationTokenInvalidError
   * @throws InvalidCredentialsError when the password is not the one of the account, whose address
   *   stays to be confirmed.
   * @throws DatabaseUnavailableError
   */
  abstract confirmEmail(
    confirmation: EmailConfirmation,
    client: AuthenticationClient,
  ): Promise<SessionCookies>;

  /**
   * Sends a link to choose a new password, if the address has an account. The caller cannot tell.
   *
   * @throws DatabaseUnavailableError
   */
  abstract forgotPassword(request: ForgottenPassword): Promise<void>;

  /**
   * Replaces the password, closes every session of the account and confirms its address: whoever holds
   * the link has received it there. The other links to choose a password stop working, and an email
   * tells the change. No session is opened.
   *
   * @throws PasswordBreachedError the link can still be used.
   * @throws ResetTokenInvalidError
   * @throws DatabaseUnavailableError
   */
  abstract resetPassword(request: NewPassword): Promise<void>;

  /**
   * Opens a session.
   *
   * @throws InvalidCredentialsError when the address has no account or the password is wrong: the
   *   caller cannot tell which, not even by the time it takes.
   * @throws EmailNotVerifiedError when the password is right but the address is not confirmed yet. A
   *   new link has been sent.
   * @throws DatabaseUnavailableError
   */
  abstract signIn(credentials: Credentials, client: AuthenticationClient): Promise<SessionCookies>;

  /**
   * Finds the session of the cookie, and extends it once a day. A session older than 30 days is closed,
   * however recently it was used (ADR 0013).
   *
   * @throws DatabaseUnavailableError
   */
  abstract identify(client: AuthenticationClient): Promise<Identity>;

  /**
   * Closes the session of the cookie, if there is one.
   *
   * @throws DatabaseUnavailableError when the session may still be open.
   */
  abstract signOut(client: AuthenticationClient): Promise<SessionCookies>;
}
