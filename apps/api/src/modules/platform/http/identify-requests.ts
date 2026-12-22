import type { IncomingMessage, ServerResponse } from 'node:http';

import type { IdGenerator } from '../application/id-generator.js';
import type { RequestContext } from '../application/request-context.js';

/** Response header carrying the request identifier, on every response. */
export const REQUEST_ID_HEADER = 'X-Request-Id';

type Middleware = (
  request: IncomingMessage,
  response: ServerResponse,
  next: (error?: unknown) => void,
) => void;

/**
 * Gives each request its identifier and opens its context (ADR 0020). Registered first by
 * `configureApp`, before the body parser, so that every response has one, errors included.
 *
 * The identifier is always generated here: one sent by the client is ignored, so that nobody
 * chooses the identifier of our logs and audit events. A trusted proxy may provide one in lot 12.
 */
export function identifyRequests(context: RequestContext, ids: IdGenerator): Middleware {
  return (_request, response, next) => {
    const requestId = ids.next();
    response.setHeader(REQUEST_ID_HEADER, requestId);
    context.run({ requestId }, next);
  };
}
