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
  /** Language of the email that a sign-in may send. */
  readonly language: Language;
}

/** Values of the `Set-Cookie` headers to return to the client: they open or close its session. */
export type SessionCookies = readonly string[];

/**
 * Signs people in and out (ADR 0033). The HTTP layer only knows this port and the errors below; what
 * the authentication library answers never goes further than its implementation (ADR 0029).
 * Never `import type` it: decorator metadata needs the runtime class.
 */
export abstract class Authentication {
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
   * Closes the session of the cookie, if there is one.
   *
   * @throws DatabaseUnavailableError when the session may still be open.
   */
  abstract signOut(client: AuthenticationClient): Promise<SessionCookies>;
}
