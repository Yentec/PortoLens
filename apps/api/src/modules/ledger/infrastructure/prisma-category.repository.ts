import { Injectable } from '@nestjs/common';
import { z } from 'zod';

import { CurrentTransaction } from '../../platform/application/current-transaction.js';
import { violatedIndexOf } from '../../platform/application/describe-error.js';
import { RequestContext } from '../../platform/application/request-context.js';
import type { CategoryRepository, NameHolder } from '../application/category.repository.js';
import { CategoryNameTakenError } from '../application/category-name-taken.error.js';
import type { Category } from '../domain/category.js';

/** The unique index of K1: written in a migration, Prisma does not know it. */
const NAME_INDEX = 'category_workspace_name_lower_key';

const CATEGORY = { id: true, name: true, kind: true, archivedAt: true, version: true } as const;

const nameHolderRows = z.array(z.object({ id: z.uuid(), isArchived: z.boolean() })).max(1);

@Injectable()
export class PrismaCategoryRepository implements CategoryRepository {
  constructor(
    private readonly transaction: CurrentTransaction,
    private readonly requestContext: RequestContext,
  ) {}

  findAll(): Promise<Category[]> {
    const { workspaceId } = this.requestContext.tenant;
    return this.transaction.client.category.findMany({
      where: { workspaceId },
      select: CATEGORY,
      orderBy: { name: 'asc' },
    });
  }

  async findNameHolder(name: string): Promise<NameHolder | undefined> {
    const { workspaceId } = this.requestContext.tenant;
    // The expression of the index, so that both agree on what the same name is.
    const rows = await this.transaction.client.$queryRaw`
      SELECT id::text, archived_at IS NOT NULL AS "isArchived"
        FROM category
       WHERE workspace_id = ${workspaceId}::uuid AND lower(name) = lower(${name})`;
    return nameHolderRows.parse(rows)[0];
  }

  async create({ id, name, kind, archivedAt, version }: Category): Promise<void> {
    const { workspaceId } = this.requestContext.tenant;
    await refuseTakenName(
      this.transaction.client.category.create({
        data: { id, workspaceId, name, kind, archivedAt, version },
      }),
    );
  }
}

/** The transaction is aborted: nothing can be read any more, not even whose name it is. */
async function refuseTakenName(write: Promise<unknown>): Promise<void> {
  try {
    await write;
  } catch (error) {
    throw violatedIndexOf(error) === NAME_INDEX ? new CategoryNameTakenError() : error;
  }
}
