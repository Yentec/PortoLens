import type { NestApplicationOptions } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';

import { AppConfig } from './config/app-config.js';
import { AuthGuard } from './modules/identity/http/auth.guard.js';
import { IdGenerator } from './modules/platform/application/id-generator.js';
import { RequestContext } from './modules/platform/application/request-context.js';
import { UnitOfWork } from './modules/platform/application/unit-of-work.js';
import { checkOrigin } from './modules/platform/http/check-origin.js';
import { IdempotencyInterceptor } from './modules/platform/http/idempotency.interceptor.js';
import { identifyRequests } from './modules/platform/http/identify-requests.js';
import { logRequests } from './modules/platform/http/log-requests.js';
import { ProblemDetailsFilter } from './modules/platform/http/problem-details.filter.js';
import { RateLimitGuard } from './modules/platform/http/rate-limit.guard.js';
import { setSecurityHeaders } from './modules/platform/http/set-security-headers.js';
import { UnitOfWorkInterceptor } from './modules/platform/http/unit-of-work.interceptor.js';
import { VersionInterceptor } from './modules/platform/http/version.interceptor.js';
import { ZodValidationPipe } from './modules/platform/http/zod-validation.pipe.js';
import { IdempotencyStore } from './modules/platform/infrastructure/idempotency-store.js';
import { RequestLogger } from './modules/platform/infrastructure/request-logger.js';
import { WorkspaceMemberGuard } from './modules/workspace/http/workspace-member.guard.js';

/** Largest JSON body accepted by the API; a bigger one answers 413. */
const JSON_BODY_LIMIT = '100kb';

/**
 * Options of the application factory, shared by main.ts and the API tests like `configureApp`.
 *
 * NestJS would otherwise also parse URL-encoded bodies. A cross-site HTML form can send those
 * without a CORS preflight, so only JSON is read (see `configureApp`, ADR 0019).
 */
export const APP_OPTIONS = {
  bodyParser: false,
  // Startup lines wait for RequestLogger (configureApp), so that every line has the same format.
  bufferLogs: true,
} satisfies NestApplicationOptions;

/**
 * Application-wide HTTP settings, shared by main.ts and the API tests
 * so that tests exercise exactly the production configuration.
 * The application must be created with `APP_OPTIONS`.
 */
export function configureApp<T extends NestExpressApplication>(app: T): T {
  // Every route is served under /api (the web app and the API share one origin, ADR 0013).
  app.setGlobalPrefix('api');

  // First of all, before the body parser: every response, errors included, has its identifier.
  const requestContext = app.get(RequestContext);
  app.useLogger(new RequestLogger(requestContext));
  app.use(identifyRequests(requestContext, app.get(IdGenerator)));
  app.use(logRequests());

  // Before the body parser too: an error is as protected as a success (ADR 0025).
  app.use(setSecurityHeaders());
  // Express would send a hash of each body as its ETag: useless without a cache, and If-Match
  // must only see the version of an entity.
  app.disable('etag');

  // Before the body parser as well: the body of another site is not worth reading (ADR 0034).
  app.use(checkOrigin(app.get(AppConfig).appOrigin));

  app.useBodyParser('json', { limit: JSON_BODY_LIMIT });

  // In this order: refusing a request that comes too often must cost nothing, not even a session
  // lookup (ADR 0026). Then every route needs a session, unless it is @Public(), and those of a
  // workspace need a member of it (ADR 0034).
  app.useGlobalGuards(app.get(RateLimitGuard), app.get(AuthGuard), app.get(WorkspaceMemberGuard));

  // First, so that a replayed answer has its ETag too (ADR 0038).
  // A request that acts for a tenant is one transaction, committed before its response (ADR 0021).
  // Inside it, a POST runs once per idempotency key: the key is committed with the writes (ADR 0023).
  app.useGlobalInterceptors(
    new VersionInterceptor(),
    new UnitOfWorkInterceptor(app.get(UnitOfWork), requestContext),
    new IdempotencyInterceptor(app.get(IdempotencyStore), requestContext),
  );

  // Body, query and path parameters reach a controller only through their schema (ADR 0022).
  app.useGlobalPipes(new ZodValidationPipe());

  // Every error, including unknown routes and unreadable bodies, is a Problem Details response.
  app.useGlobalFilters(new ProblemDetailsFilter(app.getHttpAdapter(), requestContext));

  // Close connections cleanly on SIGTERM/SIGINT (container stop, Ctrl+C).
  app.enableShutdownHooks();

  return app;
}
