import { Injectable } from '@nestjs/common';

import { NotFoundError } from '../../platform/application/not-found.error.js';
import { RequestContext } from '../../platform/application/request-context.js';
import { UnitOfWork } from '../../platform/application/unit-of-work.js';
import { MembershipRepository } from './membership.repository.js';

/** Lets a request act in a workspace, if its user is a member of it (ADR 0034). */
@Injectable()
export class WorkspaceAccess {
  constructor(
    private readonly unitOfWork: UnitOfWork,
    private readonly memberships: MembershipRepository,
    private readonly requestContext: RequestContext,
  ) {}

  /** @throws NotFoundError for an unknown workspace and for the one of someone else alike. */
  async enter(workspaceId: string): Promise<void> {
    const membership = await this.unitOfWork.readAsUser(() =>
      this.memberships.findMineIn(workspaceId),
    );
    if (membership === undefined) {
      throw new NotFoundError();
    }
    // As the database writes it, whatever the case of the identifier received.
    this.requestContext.actsIn(membership.workspaceId);
  }
}
