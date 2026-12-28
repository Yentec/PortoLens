import type { IncomingMessage, ServerResponse } from 'node:http';

/** These methods never write (ADR 0021), and a browser may leave their `Origin` out. */
const METHODS_WITHOUT_ORIGIN = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * A write that does not come from the web application: the API answers 403 ORIGIN_NOT_ALLOWED
 * (`problem.ts`).
 */
export class OriginNotAllowedError extends Error {
  override readonly name = 'OriginNotAllowedError';

  constructor() {
    // Never the origin received: it is anything a client typed.
    super('The Origin header of the request is not the one of the web application.');
  }
}

/**
 * Refuses the writes that another site makes a browser send, with the cookies of the user
 * (ADR 0034). Registered by `configureApp` before the body parser: a refused body is never read.
 *
 * A browser sets `Origin` itself on every write, and no page can change it. A missing one is
 * refused too: this API has no other client than the web application.
 */
export function checkOrigin(appOrigin: string) {
  return (
    request: IncomingMessage,
    _response: ServerResponse,
    next: (error?: unknown) => void,
  ): void => {
    const allowed =
      METHODS_WITHOUT_ORIGIN.has(request.method ?? '') || request.headers.origin === appOrigin;
    next(allowed ? undefined : new OriginNotAllowedError());
  };
}
