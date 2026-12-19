import type { IncomingMessage, ServerResponse } from 'node:http';

import helmet from 'helmet';

type Middleware = (
  request: IncomingMessage,
  response: ServerResponse,
  next: (error?: unknown) => void,
) => void;

/**
 * Sets the security headers of every response (ADR 0025). Registered by `configureApp` before the
 * body parser, so that errors have them too.
 *
 * The API only answers JSON. Opened as a page, a response may load nothing and be framed by no
 * one; the policy of the web application is a separate one, set where its pages are served.
 */
export function setSecurityHeaders(): Middleware {
  const setHelmetHeaders = helmet({
    contentSecurityPolicy: {
      useDefaults: false,
      directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] },
    },
    xFrameOptions: { action: 'deny' },
  });
  return (request, response, next) => {
    // Financial data: never written to the disk of the browser nor kept by a proxy.
    response.setHeader('Cache-Control', 'no-store');
    setHelmetHeaders(request, response, next);
  };
}
