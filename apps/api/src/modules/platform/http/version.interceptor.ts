import type { IncomingMessage, ServerResponse } from 'node:http';

import type { CallHandler, ExecutionContext, NestInterceptor } from '@nestjs/common';
import { versionSchema } from '@portolens/contracts';
import { map, type Observable } from 'rxjs';

import { checksVersion } from './if-match.js';

/** What Express adds to the request: the template of the route that matched. */
type RoutedRequest = IncomingMessage & { readonly route: { readonly path: string } };

const WORKSPACE_PARAMETER = ':workspaceId';

/**
 * A route changes an entity without an `@IfMatch()` parameter: a bug (500), whatever the request. Two
 * people could overwrite each other's changes without knowing it.
 */
export class UncheckedVersionError extends Error {
  override readonly name = 'UncheckedVersionError';

  constructor() {
    super('A route that changes an entity has no @IfMatch() parameter.');
  }
}

/**
 * Versions of the entities of a workspace (ADR 0038): refuses the routes that change one without
 * reading `If-Match`, and sends the version of the answer as its `ETag`.
 *
 * Registered first by `configureApp`: an answer replayed by `IdempotencyInterceptor` gets its `ETag`
 * like any other, without having been stored with it.
 */
export class VersionInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler<unknown>): Observable<unknown> {
    const { method = '', route } = context.switchToHttp().getRequest<RoutedRequest>();
    if (changesEntity(method, route.path) && !checksVersion(context)) {
      throw new UncheckedVersionError();
    }
    if (method === 'PUT') {
      // An ETag would tell the client that the API saved exactly what it was sent (RFC 9110, section
      // 9.3.4). It does not: it cleans names, and adds properties. The body has the version.
      return next.handle();
    }
    const response = context.switchToHttp().getResponse<ServerResponse>();
    return next.handle().pipe(
      map((body) => {
        const version = versionOf(body);
        if (version !== undefined) {
          response.setHeader('ETag', `"${version}"`);
        }
        return body;
      }),
    );
  }
}

/**
 * Whether a route of a workspace changes something that exists. A `POST` does when its path names
 * what it acts on (`/accounts/:accountId/archive`), and creates something otherwise (`/accounts`).
 */
function changesEntity(method: string, path: string): boolean {
  const parameters = path.split('/').filter((segment) => segment.startsWith(':'));
  if (!parameters.includes(WORKSPACE_PARAMETER)) {
    return false;
  }
  return method === 'POST'
    ? parameters.some((parameter) => parameter !== WORKSPACE_PARAMETER)
    : ['PUT', 'PATCH', 'DELETE'].includes(method);
}

/** The version of the entity that is the whole answer: a list has none. */
function versionOf(body: unknown): number | undefined {
  if (typeof body !== 'object' || body === null || !('version' in body)) {
    return undefined;
  }
  return versionSchema.safeParse(body.version).data;
}
