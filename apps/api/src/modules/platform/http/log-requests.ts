import { AsyncResource } from 'node:async_hooks';
import type { IncomingMessage, ServerResponse } from 'node:http';

import { Logger } from '@nestjs/common';

/** What Express adds to the request once a route matches. */
type RoutedRequest = IncomingMessage & { route?: { path?: unknown } };

type Middleware = (
  request: RoutedRequest,
  response: ServerResponse,
  next: (error?: unknown) => void,
) => void;

/**
 * Probes of the hosting platform: called every few seconds, they would drown the other lines.
 * Their failures are logged anyway (DatabaseReadiness).
 */
const UNLOGGED_ROUTES = new Set(['/api/health', '/api/health/ready']);

/** Route of the not-found handler of NestJS: the path matched no route. */
const NOT_FOUND_ROUTE = '*path';

/**
 * One line per request once its response is sent (ADR 0020):
 * `GET /api/v1/workspaces/:workspaceId/operations 200 12 ms`.
 *
 * Only the route template, never the path received: paths and query strings may hold labels
 * (search filters), and an unknown path is anything a client typed. Registered right after
 * `identifyRequests`, so the line carries the request identifier.
 */
export function logRequests(): Middleware {
  const logger = new Logger('Http');
  return (request, response, next) => {
    const start = performance.now();
    // `close` comes after the response, out of the request context: bind the listener to it.
    response.once(
      'close',
      AsyncResource.bind(() => {
        const route = routeOf(request);
        if (UNLOGGED_ROUTES.has(route)) {
          return;
        }
        // Not finished: the client went away before the whole response was sent.
        const outcome = response.writableFinished ? String(response.statusCode) : 'aborted';
        const duration = Math.round(performance.now() - start);
        logger.log(`${request.method ?? '?'} ${route} ${outcome} ${duration} ms`);
      }),
    );
    next();
  };
}

function routeOf(request: RoutedRequest): string {
  const path = request.route?.path;
  if (typeof path !== 'string') {
    // Rejected before routing: origin not allowed, unreadable or oversized body.
    return '(not routed)';
  }
  return path === NOT_FOUND_ROUTE ? '(unknown route)' : path;
}
