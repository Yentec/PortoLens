import { Controller, Get, Param } from '@nestjs/common';
import { idSchema, type OperationResponse } from '@portolens/contracts';
import { z } from 'zod';

import { createZodDto } from '../../platform/http/zod-dto.js';
import { OperationRepository } from '../application/operation.repository.js';
import { toOperationResponse } from './operation-response.js';

class OperationParams extends createZodDto(
  z.strictObject({ workspaceId: idSchema, operationId: idSchema }),
) {}

/** The operations of a workspace, whatever their type (ADR 0012, 0045). */
@Controller('v1/workspaces/:workspaceId/operations')
export class OperationsController {
  constructor(private readonly operations: OperationRepository) {}

  @Get(':operationId')
  async read(@Param() { operationId }: OperationParams): Promise<OperationResponse> {
    return toOperationResponse(await this.operations.find(operationId));
  }
}
