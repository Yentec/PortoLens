import type { ServerResponse } from 'node:http';

import { type ExecutionContext, Injectable } from '@nestjs/common';
import { ThrottlerGuard, type ThrottlerLimitDetail } from '@nestjs/throttler';

/**
 * The `ThrottlerGuard` of every route, with the limits of `rateLimitOptions`. It sets
 * `Retry-After` itself: the library adds the name of the limit to it (`Retry-After-authentication`),
 * which no client reads (ADR 0033).
 */
@Injectable()
export class RateLimitGuard extends ThrottlerGuard {
  protected override async throwThrottlingException(
    context: ExecutionContext,
    detail: ThrottlerLimitDetail,
  ): Promise<void> {
    const response = context.switchToHttp().getResponse<ServerResponse>();
    response.setHeader('Retry-After', detail.timeToBlockExpire);
    await super.throwThrottlingException(context, detail);
  }
}
