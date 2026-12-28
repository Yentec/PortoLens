/**
 * Port: passwords found in public data breaches, which attackers try first (ADR 0013, ADR 0032).
 *
 * An abstract class rather than an interface: it doubles as the NestJS injection token.
 * Never `import type` it: decorator metadata needs the runtime class.
 */
export abstract class BreachedPasswords {
  /**
   * Whether the password appears in a breach. It never throws: when nothing can tell, the password
   * is accepted, because an outage of a third party must not prevent signing up.
   */
  abstract includes(password: string): Promise<boolean>;
}
