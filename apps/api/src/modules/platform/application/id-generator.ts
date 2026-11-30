/**
 * Port: produces the identifier of a new entity before it is persisted (ADR 0005, ADR 0011).
 * Use cases depend on this port; the domain never generates identifiers itself.
 *
 * An abstract class rather than an interface: it doubles as the NestJS injection token, so
 * consumers simply declare `constructor(private readonly ids: IdGenerator) {}`.
 * Never `import type` it: decorator metadata needs the runtime class.
 */
export abstract class IdGenerator {
  /** A new UUID string, unique and time-ordered. */
  abstract next(): string;
}
