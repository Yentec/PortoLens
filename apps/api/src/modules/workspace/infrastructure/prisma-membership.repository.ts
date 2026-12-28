import { Injectable } from '@nestjs/common';

import { CurrentTransaction } from '../../platform/application/current-transaction.js';
import { RequestContext } from '../../platform/application/request-context.js';
import type { Membership, MembershipRepository } from '../application/membership.repository.js';

const MEMBERSHIP = { workspaceId: true, role: true } as const;

@Injectable()
export class PrismaMembershipRepository implements MembershipRepository {
  constructor(
    private readonly transaction: CurrentTransaction,
    private readonly requestContext: RequestContext,
  ) {}

  findMine(): Promise<Membership[]> {
    return this.transaction.client.membership.findMany({
      where: { userId: this.requestContext.userId },
      select: MEMBERSHIP,
      orderBy: [{ createdAt: 'asc' }, { workspaceId: 'asc' }],
    });
  }

  async findMineIn(workspaceId: string): Promise<Membership | undefined> {
    const { userId } = this.requestContext;
    const membership = await this.transaction.client.membership.findUnique({
      where: { workspaceId_userId: { workspaceId, userId } },
      select: MEMBERSHIP,
    });
    return membership ?? undefined;
  }

  async addMeAsOwner(): Promise<boolean> {
    const { workspaceId, userId } = this.requestContext.tenant;
    // Not an INSERT that fails: its error would have to be told from those of the other constraints.
    // Waits for a simultaneous creation to end, then adds nothing if it succeeded.
    const added = await this.transaction.client.$executeRaw`
      INSERT INTO membership (workspace_id, user_id, role)
      VALUES (${workspaceId}::uuid, ${userId}::uuid, 'OWNER')
      ON CONFLICT (user_id) WHERE role = 'OWNER' DO NOTHING`;
    return added === 1;
  }
}
