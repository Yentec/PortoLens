import { ServerResponse } from 'node:http';

import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Module,
  Param,
  Post,
  Res,
} from '@nestjs/common';
import { DomainError, Money } from '@portolens/primitives';

import { RequestContext } from '../../src/modules/platform/application/request-context.js';
import { PlatformModule } from '../../src/modules/platform/platform.module.js';

class UnlistedRuleError extends DomainError {}

/** An unexpected error shaped like those of PostgreSQL, which carry row values. */
export const UNEXPECTED_ERROR = Object.assign(
  new Error('message-SENTINEL', { cause: new Error('cause-SENTINEL') }),
  { detail: 'Key (name)=(detail-SENTINEL) already exists.' },
);

/** Routes that exercise the platform from end to end. Test code only: never part of the API. */
@Controller('probe')
class ProbeController {
  constructor(private readonly requestContext: RequestContext) {}

  /** Reads the identifier before and after waiting `delay` ms: other requests run meanwhile. */
  @Get('request-id/:delay')
  async requestId(@Param('delay') delay: string): Promise<{ before: string; after: string }> {
    const before = this.requestContext.requestId;
    await new Promise((resolve) => setTimeout(resolve, Number(delay)));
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
  item(@Param('id') id: string): { id: string } {
    return { id };
  }

  /** Answers the size of the body rather than the body: some tests send 100 kB. */
  @Post('body')
  body(@Body() body: unknown): { parsed: boolean; length: number } {
    return { parsed: body !== undefined, length: JSON.stringify(body ?? null).length };
  }
}

@Module({ imports: [PlatformModule], controllers: [ProbeController] })
export class ProbeModule {}
