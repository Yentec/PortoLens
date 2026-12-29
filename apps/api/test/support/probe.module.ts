import { IncomingMessage, ServerResponse } from 'node:http';

import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  type MiddlewareConsumer,
  Module,
  type NestModule,
  Param,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import { idSchema } from '@portolens/contracts';
import { DomainError, Money } from '@portolens/primitives';
import { z } from 'zod';

import { CurrentTransaction } from '../../src/modules/platform/application/current-transaction.js';
import {
  RequestContext,
  type Tenant,
} from '../../src/modules/platform/application/request-context.js';
import { Public } from '../../src/modules/platform/http/public.js';
import { createZodDto } from '../../src/modules/platform/http/zod-dto.js';
import { PlatformModule } from '../../src/modules/platform/platform.module.js';
import { PROBE_TENANT_HEADER, TenantProbeController } from './tenant-probe.controller.js';
import { VersionedProbeController } from './versioned-probe.controller.js';

class UnlistedRuleError extends DomainError {}

/** An unexpected error shaped like those of PostgreSQL, which carry row values. */
export const UNEXPECTED_ERROR = Object.assign(
  new Error('message-SENTINEL', { cause: new Error('cause-SENTINEL') }),
  { detail: 'Key (name)=(detail-SENTINEL) already exists.' },
);

class DelayParams extends createZodDto(
  z.strictObject({ delay: z.coerce.number().int().min(0).max(1_000) }),
) {}

class ItemParams extends createZodDto(z.strictObject({ id: z.string() })) {}

/** Any JSON object: the tests of this route are about reading the body, not its content. */
class AnyObjectBody extends createZodDto(z.looseObject({})) {}

class ValidatedParams extends createZodDto(z.strictObject({ itemId: idSchema })) {}

class ValidatedQuery extends createZodDto(
  z.strictObject({
    limit: z.coerce.number().int().min(1).max(100),
    search: z.string().max(50).optional(),
  }),
) {}

class ValidatedBody extends createZodDto(
  z.strictObject({
    label: z.string().min(1).max(20),
    lines: z.array(z.strictObject({ amount: z.string().regex(/^-?\d{1,15}(\.\d{1,4})?$/) })).min(1),
  }),
) {}

/** What reached the handlers of the validation probes, in order: tests check what got through. */
export const RECEIVED_INPUTS: unknown[] = [];

/** Routes that exercise the platform from end to end. Test code only: never part of the API. */
@Public()
@Controller('probe')
class ProbeController {
  constructor(private readonly requestContext: RequestContext) {}

  /** Reads the identifier before and after waiting `delay` ms: other requests run meanwhile. */
  @Get('request-id/:delay')
  async requestId(@Param() { delay }: DelayParams): Promise<{ before: string; after: string }> {
    const before = this.requestContext.requestId;
    await new Promise((resolve) => setTimeout(resolve, delay));
    return { before, after: this.requestContext.requestId };
  }

  @Get('domain-error')
  domainError(): void {
    Money.of('1.234', 'EUR');
  }

  @Get('unlisted-domain-error')
  unlistedDomainError(): void {
    throw new UnlistedRuleError('RULE_NOBODY_LISTED', 'A rule is broken.');
  }

  @Get('unexpected-error')
  unexpectedError(): void {
    throw UNEXPECTED_ERROR;
  }

  @Get('unmapped-http-exception')
  unmappedHttpException(): void {
    throw new ForbiddenException('message-SENTINEL');
  }

  @Get('error-after-headers')
  errorAfterHeaders(@Res() response: ServerResponse): void {
    response.write('partial');
    throw UNEXPECTED_ERROR;
  }

  @Get('items/:id')
  item(@Param() { id }: ItemParams): { id: string } {
    return { id };
  }

  /** Answers the size of the body rather than the body: some tests send 100 kB. */
  @Post('body')
  body(@Body() body: AnyObjectBody): { length: number } {
    return { length: JSON.stringify(body).length };
  }

  /** Answers what it received, after validation and conversion. */
  @Post('validation/:itemId')
  validation(
    @Param() params: ValidatedParams,
    @Query() query: ValidatedQuery,
    @Body() body: ValidatedBody,
  ): unknown {
    const input = { params, query, body };
    RECEIVED_INPUTS.push(input);
    return input;
  }

  // Inputs without a Zod DTO: bugs, which the validation pipe refuses whatever the request.

  @Post('unvalidated/body')
  unvalidatedBody(@Body() body: unknown): void {
    RECEIVED_INPUTS.push(body);
  }

  @Get('unvalidated/query')
  unvalidatedQuery(@Query() query: Record<string, string>): void {
    RECEIVED_INPUTS.push(query);
  }

  @Get('unvalidated/param/:id')
  unvalidatedParam(@Param('id') id: string): void {
    RECEIVED_INPUTS.push(id);
  }
}

/** Declares nothing about sessions, as the routes of a business module do. */
@Controller('probe/session')
class SessionProbeController {
  constructor(private readonly requestContext: RequestContext) {}

  @Get()
  read(): { userId: string } {
    return { userId: this.requestContext.userId };
  }
}

/** What the request sees: every workspace that Row-Level Security lets through. */
export interface SeenWorkspace {
  tenant: Tenant;
  workspaces: { id: string; name: string }[];
}

/** Declares nothing about its workspace but its path, as the routes of a business module do. */
@Controller('probe/workspaces/:workspaceId')
class WorkspaceProbeController {
  constructor(
    private readonly requestContext: RequestContext,
    private readonly transaction: CurrentTransaction,
  ) {}

  @Get()
  async read(): Promise<SeenWorkspace> {
    const { tenant } = this.requestContext;
    const workspaces = await this.transaction.client.workspace.findMany({
      select: { id: true, name: true },
    });
    return { tenant, workspaces };
  }

  /** Public by mistake: nobody is signed in, so nobody can be a member. */
  @Public()
  @Get('public')
  readWithoutSession(): Promise<SeenWorkspace> {
    return this.read();
  }
}

@Module({
  imports: [PlatformModule],
  controllers: [
    ProbeController,
    SessionProbeController,
    TenantProbeController,
    VersionedProbeController,
    WorkspaceProbeController,
  ],
})
export class ProbeModule implements NestModule {
  constructor(private readonly requestContext: RequestContext) {}

  /** Gives their tenant to the tenant probes, instead of the membership guard. */
  configure(consumer: MiddlewareConsumer): void {
    consumer
      .apply((request: IncomingMessage, _response: ServerResponse, next: () => void) => {
        const header = request.headers[PROBE_TENANT_HEADER.toLowerCase()];
        const [workspaceId, userId] = typeof header === 'string' ? header.split('/') : [];
        if (workspaceId === undefined || userId === undefined) {
          next();
          return;
        }
        const { requestId } = this.requestContext;
        this.requestContext.run({ requestId, tenant: { workspaceId, userId } }, next);
      })
      .forRoutes(TenantProbeController);
  }
}
