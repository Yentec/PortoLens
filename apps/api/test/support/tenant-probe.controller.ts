import type { ServerResponse } from 'node:http';

import { Body, Controller, Get, Param, Post, Res } from '@nestjs/common';
import { Money } from '@portolens/primitives';
import { z } from 'zod';

import { AuditLog } from '../../src/modules/platform/application/audit-log.js';
import { CurrentTransaction } from '../../src/modules/platform/application/current-transaction.js';
import { IdGenerator } from '../../src/modules/platform/application/id-generator.js';
import {
  RequestContext,
  type Tenant,
} from '../../src/modules/platform/application/request-context.js';
import { Public } from '../../src/modules/platform/http/public.js';
import { createZodDto } from '../../src/modules/platform/http/zod-dto.js';

/**
 * Header that gives the tenant of a request to the tenant probes: `<workspaceId>/<userId>`.
 * Test code only: in the API, the membership guard sets it (ADR 0034). These routes are therefore
 * public: their tests are about what comes after the guards.
 */
export const PROBE_TENANT_HEADER = 'X-Probe-Tenant';

export function probeTenantHeader({ workspaceId, userId }: Tenant): string {
  return `${workspaceId}/${userId}`;
}

class AppendParams extends createZodDto(z.strictObject({ suffix: z.string().max(5) })) {}

class AppendBody extends createZodDto(
  z.strictObject({
    note: z.string(),
    tags: z.array(z.string()),
    delay: z.int().max(1_000),
    status: z.int().min(200).max(499).default(202),
  }),
) {}

class RenameBody extends createZodDto(z.strictObject({ name: z.string().min(1).max(50) })) {}

/**
 * Stands for the routes of a business module: they query as a repository would, and none of them
 * opens a transaction. Test code only: never part of the API.
 */
@Public()
@Controller('probe/tenant')
export class TenantProbeController {
  constructor(
    private readonly transaction: CurrentTransaction,
    private readonly requestContext: RequestContext,
    private readonly ids: IdGenerator,
    private readonly audit: AuditLog,
  ) {}

  @Get('workspaces')
  async workspaces(): Promise<unknown> {
    return this.transaction.client.$queryRaw`SELECT id::text, name FROM workspace`;
  }

  @Post('rename')
  async rename(@Body() { name }: RenameBody): Promise<{ name: string }> {
    await this.writeName(name);
    return { name };
  }

  /**
   * Adds `suffix` to the name of the workspace, after `delay` ms: the name tells how many times it
   * ran. Answers with `status`, 202 by default (NestJS would answer 201), without any error.
   */
  @Post('append/:suffix')
  async append(
    @Param() { suffix }: AppendParams,
    @Body() { note, delay, status }: AppendBody,
    @Res({ passthrough: true }) response: ServerResponse,
  ): Promise<{ note: string; suffix: string }> {
    await this.transaction.client.$executeRaw`UPDATE workspace SET name = name || ${suffix}`;
    await new Promise((resolve) => setTimeout(resolve, delay));
    response.statusCode = status;
    return { note, suffix };
  }

  /** Records its change, as a use case does, then fails if the new name is `fail`. */
  @Post('audited-rename')
  async auditedRename(@Body() { name }: RenameBody): Promise<{ name: string }> {
    await this.writeName(name);
    await this.audit.record({
      action: 'workspace.renamed',
      entityId: this.requestContext.tenant.workspaceId,
      before: { name: 'Household' },
      after: { name },
    });
    if (name === 'fail') {
      Money.of('1.234', 'EUR');
    }
    return { name };
  }

  /** Breaks a business rule (422) once something has been written. */
  @Post('rename-then-fail')
  async renameThenFail(@Body() { name }: RenameBody): Promise<void> {
    await this.writeName(name);
    Money.of('1.234', 'EUR');
  }

  /** A read that writes: a bug. */
  @Get('rename')
  async renameOnRead(): Promise<void> {
    await this.writeName('Renamed by a GET');
  }

  /** Succeeds, but a deferred trigger refuses its operation without an entry at COMMIT. */
  @Post('invalid-operation')
  async invalidOperation(): Promise<{ saved: boolean }> {
    const { workspaceId, userId } = this.requestContext.tenant;
    await this.transaction.client.$executeRaw`
      INSERT INTO operation (id, workspace_id, type, created_by, updated_by, updated_at)
      VALUES (${this.ids.next()}::uuid, ${workspaceId}::uuid, 'TRANSACTION',
              ${userId}::uuid, ${userId}::uuid, now())`;
    return { saved: true };
  }

  private async writeName(name: string): Promise<void> {
    await this.transaction.client.$executeRaw`UPDATE workspace SET name = ${name}`;
  }
}
