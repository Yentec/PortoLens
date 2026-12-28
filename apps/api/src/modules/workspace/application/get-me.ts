import { Injectable } from '@nestjs/common';

import { CurrentUser, type UserProfile } from '../../identity/application/current-user.js';
import { UnitOfWork } from '../../platform/application/unit-of-work.js';
import { type Membership, MembershipRepository } from './membership.repository.js';

export interface Me {
  readonly user: UserProfile;
  readonly memberships: readonly Membership[];
}

/** Who is signed in, and in which workspaces they may act (ADR 0034). */
@Injectable()
export class GetMe {
  constructor(
    private readonly unitOfWork: UnitOfWork,
    private readonly currentUser: CurrentUser,
    private readonly memberships: MembershipRepository,
  ) {}

  execute(): Promise<Me> {
    return this.unitOfWork.readAsUser(async () => ({
      user: await this.currentUser.read(),
      memberships: await this.memberships.findMine(),
    }));
  }
}
