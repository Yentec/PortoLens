import { Injectable } from '@nestjs/common';
import { isCurrency } from '@portolens/primitives';

import { CurrentTransaction } from '../../platform/application/current-transaction.js';
import { NotFoundError } from '../../platform/application/not-found.error.js';
import { RequestContext } from '../../platform/application/request-context.js';
import type { Workspace, WorkspaceRepository } from '../application/workspace.repository.js';

@Injectable()
export class PrismaWorkspaceRepository implements WorkspaceRepository {
  constructor(
    private readonly transaction: CurrentTransaction,
    private readonly requestContext: RequestContext,
  ) {}

  async create({ id, name, baseCurrency, timezone }: Workspace): Promise<void> {
    await this.transaction.client.workspace.create({ data: { id, name, baseCurrency, timezone } });
  }

  async findCurrent(): Promise<Workspace> {
    const workspace = await this.transaction.client.workspace.findUnique({
      where: { id: this.requestContext.tenant.workspaceId },
      select: { id: true, name: true, baseCurrency: true, timezone: true },
    });
    if (workspace === null) {
      throw new NotFoundError();
    }
    const { baseCurrency } = workspace;
    if (!isCurrency(baseCurrency)) {
      throw new Error('The currency of this workspace is not supported.');
    }
    return { ...workspace, baseCurrency };
  }
}
