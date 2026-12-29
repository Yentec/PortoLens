import type { IncomingMessage, ServerResponse } from 'node:http';

import type { CallHandler, ExecutionContext, NestInterceptor } from '@nestjs/common';
import { from, lastValueFrom, type Observable } from 'rxjs';

import type { RequestContext } from '../application/request-context.js';
import type { IdempotencyStore } from '../infrastructure/idempotency-store.js';
import {
  IDEMPOTENCY_KEY_HEADER,
  IdempotencyKeyError,
  parseIdempotencyKey,
} from './idempotency-key.js';
import { fingerprintOf } from './request-fingerprint.js';

/** What Express adds to the request: the path received, and the body once parsed. */
type ExpressRequest = IncomingMessage & { readonly originalUrl: string; readonly body: unknown };

/**
 * Runs each POST made for a tenant once per `Idempotency-Key` (ADR 0012, ADR 0023): sent again, it
 * receives the response of the first time and the controller does not run.
 *
 * Registered after `UnitOfWorkInterceptor`, so inside its transaction: the key is committed with
 * the writes. A request that throws is rolled back with its key, and can be sent again.
 */
export class IdempotencyInterceptor implements NestInterceptor {
  constructor(
    private readonly store: IdempotencyStore,
    private readonly requestContext: RequestContext,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler<unknown>): Observable<unknown> {
    const request = context.switchToHttp().getRequest<ExpressRequest>();
    const tenant = this.requestContext.current()?.tenant;
    if (request.method !== 'POST' || tenant === undefined) {
      return next.handle();
    }
    const response = context.switchToHttp().getResponse<ServerResponse>();
    return from(this.runOnce(request, response, tenant.userId, next));
  }

  private async runOnce(
    request: ExpressRequest,
    response: ServerResponse,
    userId: string,
    next: CallHandler<unknown>,
  ): Promise<unknown> {
    const key = parseIdempotencyKey(request.headers[IDEMPOTENCY_KEY_HEADER]);
    const { originalUrl: url, body: requestBody } = request;
    const requestHash = fingerprintOf({
      method: 'POST',
      url,
      userId,
      body: requestBody,
      ifMatch: request.headers['if-match'],
    });

    if (!(await this.store.lock(key))) {
      throw new IdempotencyKeyError('IDEMPOTENCY_KEY_IN_USE');
    }
    const stored = await this.store.find(key);
    if (stored !== undefined) {
      if (stored.requestHash !== requestHash) {
        throw new IdempotencyKeyError('IDEMPOTENCY_KEY_REUSED');
      }
      response.statusCode = stored.status;
      return stored.body;
    }

    const body = await lastValueFrom(next.handle(), { defaultValue: undefined });
    // Whatever the status: no error was thrown, so the writes will be committed, and the request
    // must not run again.
    await this.store.save(key, { requestHash, status: response.statusCode, body });
    return body;
  }
}
