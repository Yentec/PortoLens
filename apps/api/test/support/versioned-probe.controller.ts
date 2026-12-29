import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put } from '@nestjs/common';
import { idSchema } from '@portolens/contracts';
import { z } from 'zod';

import { expectVersion } from '../../src/modules/platform/application/concurrent-modification.error.js';
import { CurrentTransaction } from '../../src/modules/platform/application/current-transaction.js';
import { IdGenerator } from '../../src/modules/platform/application/id-generator.js';
import { NotFoundError } from '../../src/modules/platform/application/not-found.error.js';
import { RequestContext } from '../../src/modules/platform/application/request-context.js';
import { IfMatch } from '../../src/modules/platform/http/if-match.js';
import { createZodDto } from '../../src/modules/platform/http/zod-dto.js';

export interface Item {
  readonly id: string;
  readonly name: string;
  readonly version: number;
  readonly archived: boolean;
}

class ItemsParams extends createZodDto(z.strictObject({ workspaceId: idSchema })) {}

class ItemParams extends createZodDto(
  z.strictObject({ workspaceId: idSchema, itemId: idSchema }),
) {}

class ItemBody extends createZodDto(z.strictObject({ name: z.string().trim().min(1) })) {}

/**
 * An entity with a version, handled as a business module does (ADR 0038). Its rows are categories.
 * Test code only: never part of the API.
 */
@Controller('probe/workspaces/:workspaceId/items')
export class VersionedProbeController {
  constructor(
    private readonly transaction: CurrentTransaction,
    private readonly requestContext: RequestContext,
    private readonly ids: IdGenerator,
  ) {}

  @Get()
  async list(@Param() _params: ItemsParams): Promise<Item[]> {
    return this.transaction.client.$queryRaw<Item[]>`
      SELECT id::text, name, version, archived_at IS NOT NULL AS archived FROM category`;
  }

  @Post()
  async create(@Param() _params: ItemsParams, @Body() { name }: ItemBody): Promise<Item> {
    const id = this.ids.next();
    const { workspaceId } = this.requestContext.tenant;
    await this.transaction.client.$executeRaw`
      INSERT INTO category (id, workspace_id, name, kind, updated_at)
      VALUES (${id}::uuid, ${workspaceId}::uuid, ${name}, 'EXPENSE', now())`;
    return this.load(id);
  }

  @Get(':itemId')
  async read(@Param() { itemId }: ItemParams): Promise<Item> {
    const [item] = await this.transaction.client.$queryRaw<Item[]>`
      SELECT id::text, name, version, archived_at IS NOT NULL AS archived
        FROM category WHERE id = ${itemId}::uuid`;
    if (item === undefined) {
      throw new NotFoundError();
    }
    return item;
  }

  @Put(':itemId')
  async rename(
    @Param() { itemId }: ItemParams,
    @Body() { name }: ItemBody,
    @IfMatch() version: number,
  ): Promise<Item> {
    const item = await this.load(itemId);
    if (item.name === name) {
      return item;
    }
    expectVersion(item, version);
    await this.transaction.client.$executeRaw`
      UPDATE category SET name = ${name}, version = version + 1 WHERE id = ${itemId}::uuid`;
    return this.load(itemId);
  }

  @Post(':itemId/archive')
  @HttpCode(200)
  async archive(@Param() { itemId }: ItemParams, @IfMatch() version: number): Promise<Item> {
    return this.setArchived(itemId, true, version);
  }

  @Post(':itemId/unarchive')
  @HttpCode(200)
  async unarchive(@Param() { itemId }: ItemParams, @IfMatch() version: number): Promise<Item> {
    return this.setArchived(itemId, false, version);
  }

  // Routes that change an entity without @IfMatch(): bugs, refused whatever the request.

  @Put(':itemId/unchecked')
  uncheckedPut(@Param() { itemId }: ItemParams): Promise<Item> {
    return this.renameWithoutCheck(itemId);
  }

  @Patch(':itemId/unchecked')
  uncheckedPatch(@Param() { itemId }: ItemParams): Promise<Item> {
    return this.renameWithoutCheck(itemId);
  }

  @Delete(':itemId/unchecked')
  uncheckedDelete(@Param() { itemId }: ItemParams): Promise<Item> {
    return this.renameWithoutCheck(itemId);
  }

  @Post(':itemId/unchecked')
  uncheckedCommand(@Param() { itemId }: ItemParams): Promise<Item> {
    return this.renameWithoutCheck(itemId);
  }

  private async renameWithoutCheck(itemId: string): Promise<Item> {
    await this.transaction.client.$executeRaw`
      UPDATE category SET name = 'Overwritten' WHERE id = ${itemId}::uuid`;
    return this.load(itemId);
  }

  private async setArchived(itemId: string, archived: boolean, version: number): Promise<Item> {
    const item = await this.load(itemId);
    if (item.archived === archived) {
      return item;
    }
    expectVersion(item, version);
    await this.transaction.client.$executeRaw`
      UPDATE category SET archived_at = CASE WHEN ${archived} THEN now() END, version = version + 1
       WHERE id = ${itemId}::uuid`;
    return this.load(itemId);
  }

  /** With its lock: two changes of the same item follow each other. */
  private async load(itemId: string): Promise<Item> {
    const [item] = await this.transaction.client.$queryRaw<Item[]>`
      SELECT id::text, name, version, archived_at IS NOT NULL AS archived
        FROM category WHERE id = ${itemId}::uuid FOR UPDATE`;
    if (item === undefined) {
      throw new NotFoundError();
    }
    return item;
  }
}
