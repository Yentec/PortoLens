/** What happened to which kind of entity: `operation.voided`, `category.created`. */
export type AuditAction = `${string}.${string}`;

export interface AuditEntry {
  /** `<entity>.<past participle>`, in lower case, words joined with `_`. */
  readonly action: AuditAction;
  readonly entityId: string;
  /** The whole aggregate before the change. Absent when it is created. */
  readonly before?: object;
  /** The whole aggregate after the change. Absent when it is deleted. */
  readonly after?: object;
}

/**
 * Port: who changed what in a workspace (ADR 0024). A use case records each change after saving it,
 * in the same transaction: the event is committed with the change, or not at all.
 *
 * The user, the workspace and the request come from the context, never from the caller.
 * Snapshots hold amounts and labels: they go to the database only, never to the logs (ADR 0013).
 *
 * An abstract class rather than an interface: it doubles as the NestJS injection token.
 * Never `import type` it: decorator metadata needs the runtime class.
 */
export abstract class AuditLog {
  /**
   * @throws InvalidAuditActionError when the action is not `<entity>.<past participle>`.
   * @throws NoUnitOfWorkError outside of a unit of work.
   */
  abstract record(entry: AuditEntry): Promise<void>;
}

/** An action that the history could not be searched by: a bug. */
export class InvalidAuditActionError extends Error {
  override readonly name = 'InvalidAuditActionError';

  constructor() {
    super('An audit action is written <entity>.<past participle>, e.g. operation.voided.');
  }
}

const WORDS = '[a-z]+(?:_[a-z]+)*';
const ACTION = new RegExp(`^(${WORDS})\\.${WORDS}$`);

/**
 * The kind of entity an action is about: `operation.voided` gives `operation`. Derived rather than
 * given by the caller, so that both can never disagree.
 */
export function entityTypeOf(action: AuditAction): string {
  const entityType = ACTION.exec(action)?.[1];
  if (entityType === undefined) {
    throw new InvalidAuditActionError();
  }
  return entityType;
}
