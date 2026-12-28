import type { MemberRole } from '@portolens/contracts';

export interface Membership {
  readonly workspaceId: string;
  readonly role: MemberRole;
}

/**
 * The memberships of the user who sent the request, never those of someone else (ADR 0009). Queried
 * inside a unit of work. Never `import type` it: decorator metadata needs the runtime class.
 */
export abstract class MembershipRepository {
  /** The oldest first. */
  abstract findMine(): Promise<Membership[]>;

  /** Undefined when the workspace does not exist, or when the user is not a member of it. */
  abstract findMineIn(workspaceId: string): Promise<Membership | undefined>;

  /**
   * Makes the user the owner of the workspace of the request. False, without any change, when they
   * already own one, even if another request is creating it at the same time.
   */
  abstract addMeAsOwner(): Promise<boolean>;
}
