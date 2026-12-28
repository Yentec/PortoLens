import type { Currency } from '@portolens/primitives';

export interface Workspace {
  readonly id: string;
  readonly name: string;
  readonly baseCurrency: Currency;
  /** IANA name: it tells which day is today in this workspace (ADR 0005). */
  readonly timezone: string;
}

/**
 * The workspace of the request (`RequestContext.tenant`), never another one (ADR 0009). Queried inside
 * a unit of work. Never `import type` it: decorator metadata needs the runtime class.
 */
export abstract class WorkspaceRepository {
  /** Its owner comes next, with `MembershipRepository.addMeAsOwner`. */
  abstract create(workspace: Workspace): Promise<void>;

  /** @throws NotFoundError when it was deleted since the guard checked the membership. */
  abstract findCurrent(): Promise<Workspace>;
}
