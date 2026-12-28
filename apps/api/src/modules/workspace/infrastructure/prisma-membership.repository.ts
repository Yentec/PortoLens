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
}
