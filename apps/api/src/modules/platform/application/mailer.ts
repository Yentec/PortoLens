/** An email to one person. */
export interface Email {
  /** What it is for, e.g. `verify-email`: the only part of an email that the logs may contain. */
  readonly kind: string;
  /** One address, already validated. */
  readonly to: string;
  readonly subject: string;
  readonly text: string;
  readonly html: string;
}

/**
 * Port: sends emails (ADR 0031).
 *
 * An abstract class rather than an interface: it doubles as the NestJS injection token.
 * Never `import type` it: decorator metadata needs the runtime class.
 */
export abstract class Mailer {
  /**
   * Hands an email over and returns at once. There is nothing to await, on purpose: a response
   * that waited for the email would take longer when the address has an account, and tell so.
   *
   * It never throws: a failure is logged and the email is lost, the user asks for another one.
   */
  abstract send(email: Email): void;
}
