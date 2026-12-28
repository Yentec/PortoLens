import type { IncomingMessage, ServerResponse } from 'node:http';

import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';

import { RequestContext } from '../../platform/application/request-context.js';
import { UnauthenticatedError } from '../../platform/application/unauthenticated.error.js';
import { isPublic } from '../../platform/http/public.js';
import { Authentication } from '../application/authentication.js';
import { clientOf, setCookies } from './authentication-client.js';

/**
 * Requires a session on every route that is not `@Public()` (ADR 0034), and records its user in
 * `RequestContext`. Registered globally by `configureApp`, after the rate limit.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly authentication: Authentication,
    private readonly requestContext: RequestContext,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (isPublic(context)) {
      return true;
    }
    const http = context.switchToHttp();
    const client = clientOf(http.getRequest<IncomingMessage>());
    const { userId, cookies } = await this.authentication.identify(client);
    setCookies(http.getResponse<ServerResponse>(), cookies);
    if (userId === undefined) {
      throw new UnauthenticatedError();
    }
    this.requestContext.authenticatedAs(userId);
    return true;
  }
}
