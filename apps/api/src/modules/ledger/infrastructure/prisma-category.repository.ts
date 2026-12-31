import { Injectable } from '@nestjs/common';

import { CurrentTransaction } from '../../platform/application/current-transaction.js';
import { NotFoundError } from '../../platform/application/not-found.error.js';
import { RequestContext } from '../../platform/application/request-context.js';
import type { CategoryRepository } from '../application/category.repository.js';
import { CategoryNameTakenError } from '../application/category-name-taken.error.js';
import type { NameHolder } from '../application/name-holder.js';
import type { Category } from '../domain/category.js';
import { nameHolderRows, refuseTakenName } from './taken-name.js';

/** The unique index of K1: written in a migration, Prisma does not know it. */
const NAME_INDEX = 'category_workspace_name_lower_key';

const CATEGORY = { id: true, name: true, kind: true, archivedAt: true, version: true } as const;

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

  async load(id: string): Promise<Category> {
    const { workspaceId } = this.requestContext.tenant;
    const { client } = this.transaction;
    // Prisma has no row lock. The read comes after it, and so sees what the wait was for.
    await client.$queryRaw`
      SELECT 1 AS locked FROM category
       WHERE workspace_id = ${workspaceId}::uuid AND id = ${id}::uuid FOR UPDATE`;
    const category = await client.category.findUnique({
      where: { workspaceId_id: { workspaceId, id } },
      select: CATEGORY,
    });
    if (category === null) {
      throw new NotFoundError();
    }
    return category;
  }

  async hold(ids: readonly string[]): Promise<Category[]> {
    const { workspaceId } = this.requestContext.tenant;
    const { client } = this.transaction;
    const distinctIds = [...new Set(ids)];
    // In one order for every request. The read comes after the locks, as in `load`.
    await client.$queryRaw`
      SELECT 1 AS locked FROM category
       WHERE workspace_id = ${workspaceId}::uuid AND id = ANY(${distinctIds}::uuid[])
       ORDER BY id FOR SHARE`;
    const categories = await client.category.findMany({
      where: { workspaceId, id: { in: distinctIds } },
      select: CATEGORY,
    });
    if (categories.length !== distinctIds.length) {
      throw new NotFoundError();
    }
    return categories;
  }

  async isUsed(id: string): Promise<boolean> {
    const { workspaceId } = this.requestContext.tenant;
    const line = await this.transaction.client.line.findFirst({
      where: { workspaceId, categoryId: id },
      select: { id: true },
    });
    return line !== null;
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
      NAME_INDEX,
      CategoryNameTakenError,
    );
  }

  async save({ id, name, kind, archivedAt, version }: Category): Promise<void> {
    const { workspaceId } = this.requestContext.tenant;
    await refuseTakenName(
      this.transaction.client.category.update({
        where: { workspaceId_id: { workspaceId, id } },
        data: { name, kind, archivedAt, version },
      }),
      NAME_INDEX,
      CategoryNameTakenError,
    );
  }
}
