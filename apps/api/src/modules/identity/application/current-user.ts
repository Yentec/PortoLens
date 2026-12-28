/** An account, as other modules may know it. */
export interface UserProfile {
  readonly id: string;
  readonly email: string;
}

/**
 * The account of the user who sent the request (`RequestContext.userId`), for the other modules
 * (ADR 0034). Read inside a unit of work.
 * Never `import type` it: decorator metadata needs the runtime class.
 */
export abstract class CurrentUser {
  /** @throws UnauthenticatedError when the account was deleted since the guard read the session. */
  abstract read(): Promise<UserProfile>;
}
