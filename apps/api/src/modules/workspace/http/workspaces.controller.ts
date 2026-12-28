import { Body, Controller, Get, Post } from '@nestjs/common';
import { createWorkspaceRequestSchema, type WorkspaceResponse } from '@portolens/contracts';

import { createZodDto } from '../../platform/http/zod-dto.js';
import { CreateWorkspace } from '../application/create-workspace.js';
import { type Workspace, WorkspaceRepository } from '../application/workspace.repository.js';

class CreateWorkspaceBody extends createZodDto(createWorkspaceRequestSchema) {}

@Controller('v1/workspaces')
export class WorkspacesController {
  constructor(
    private readonly createWorkspace: CreateWorkspace,
    private readonly workspaces: WorkspaceRepository,
  ) {}

  /** No `Idempotency-Key`: sent again, it answers 409 and creates nothing (ADR 0035). */
  @Post()
  async create(@Body() body: CreateWorkspaceBody): Promise<WorkspaceResponse> {
    return toResponse(await this.createWorkspace.execute(body));
  }

  @Get(':workspaceId')
  async read(): Promise<WorkspaceResponse> {
    return toResponse(await this.workspaces.findCurrent());
  }
}

function toResponse({ id, name, baseCurrency, timezone }: Workspace): WorkspaceResponse {
  return { id, name, baseCurrency, timezone };
}
