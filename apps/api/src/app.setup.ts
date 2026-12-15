import type { NestApplicationOptions } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';

import { IdGenerator } from './modules/platform/application/id-generator.js';
import { RequestContext } from './modules/platform/application/request-context.js';
import { identifyRequests } from './modules/platform/http/identify-requests.js';
import { ProblemDetailsFilter } from './modules/platform/http/problem-details.filter.js';

/** Largest JSON body accepted by the API; a bigger one answers 413. */
const JSON_BODY_LIMIT = '100kb';

/**
 * Options of the application factory, shared by main.ts and the API tests like `configureApp`.
 *
 * NestJS would otherwise also parse URL-encoded bodies. A cross-site HTML form can send those
 * without a CORS preflight, so only JSON is read (see `configureApp`, ADR 0019).
 */
export const APP_OPTIONS = { bodyParser: false } satisfies NestApplicationOptions;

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
  app.use(identifyRequests(requestContext, app.get(IdGenerator)));

  app.useBodyParser('json', { limit: JSON_BODY_LIMIT });

  // Every error, including unknown routes and unreadable bodies, is a Problem Details response.
  app.useGlobalFilters(new ProblemDetailsFilter(app.getHttpAdapter(), requestContext));

  // Close connections cleanly on SIGTERM/SIGINT (container stop, Ctrl+C).
  app.enableShutdownHooks();

  return app;
}
