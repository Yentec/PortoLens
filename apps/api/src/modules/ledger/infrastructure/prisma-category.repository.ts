import { Injectable } from '@nestjs/common';

import { CurrentTransaction } from '../../platform/application/current-transaction.js';
import { RequestContext } from '../../platform/application/request-context.js';
import type { Category, CategoryRepository } from '../application/category.repository.js';

@Injectable()
export class PrismaCategoryRepository implements CategoryRepository {
  constructor(
    private readonly transaction: CurrentTransaction,
    private readonly requestContext: RequestContext,
  ) {}

  async create({ id, name, kind }: Category): Promise<void> {
    const { workspaceId } = this.requestContext.tenant;
    await this.transaction.client.category.create({ data: { id, workspaceId, name, kind } });
  }
}
