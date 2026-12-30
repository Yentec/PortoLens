import { Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import {
  idSchema,
  type OperationResponse,
  operationsQuerySchema,
  type OperationsResponse,
} from '@portolens/contracts';
import { CalendarDate } from '@portolens/primitives';
import { z } from 'zod';

import { IfMatch } from '../../platform/http/if-match.js';
import { createZodDto } from '../../platform/http/zod-dto.js';
import { OperationRepository } from '../application/operation.repository.js';
import { VoidOperation } from '../application/void-operation.js';
import { fromCursor, toCursor } from './operation-cursor.js';
import { toOperationResponse } from './operation-response.js';

class OperationParams extends createZodDto(
  z.strictObject({ workspaceId: idSchema, operationId: idSchema }),
) {}

/** The cursor is read here, to answer 400 to one that the API did not write. */
class OperationsQuery extends createZodDto(
  operationsQuerySchema.transform(({ cursor, ...query }, context) => {
    const after = cursor === undefined ? undefined : fromCursor(cursor);
    if (cursor !== undefined && after === undefined) {
      context.addIssue({ code: 'custom', path: ['cursor'] });
    }
    return { ...query, after };
  }),
) {}

/** The operations of a workspace, whatever their type (ADR 0012, 0045). */
@Controller('v1/workspaces/:workspaceId/operations')
export class OperationsController {
  constructor(
    private readonly operations: OperationRepository,
    private readonly voidOperation: VoidOperation,
  ) {}

  @Get()
  async list(
    @Query() { accountId, categoryId, from, to, search, voided, limit, after }: OperationsQuery,
  ): Promise<OperationsResponse> {
    const filter = {
      accountId,
      categoryId,
      from: from === undefined ? undefined : CalendarDate.parse(from),
      to: to === undefined ? undefined : CalendarDate.parse(to),
      words: search?.split(/\s+/).filter((word) => word !== '') ?? [],
      withVoided: voided,
    };
    const { items, end } = await this.operations.findPage(filter, limit, after);
    return {
      items: items.map(({ operation, balanceAfter }) => ({
        ...toOperationResponse(operation),
        balanceAfter: balanceAfter?.toJSON() ?? null,
      })),
      nextCursor: end === undefined ? null : toCursor(end),
    };
  }

  @Get(':operationId')
  async read(@Param() { operationId }: OperationParams): Promise<OperationResponse> {
    return toOperationResponse(await this.operations.find(operationId));
  }

  @Post(':operationId/void')
  @HttpCode(200)
  async void(
    @Param() { operationId: id }: OperationParams,
    @IfMatch() version: number,
  ): Promise<OperationResponse> {
    return toOperationResponse(await this.voidOperation.execute({ id, version }));
  }
}
