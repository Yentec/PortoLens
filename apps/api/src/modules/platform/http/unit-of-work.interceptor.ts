import type { IncomingMessage } from 'node:http';

import type { CallHandler, ExecutionContext, NestInterceptor } from '@nestjs/common';
import { from, lastValueFrom, type Observable } from 'rxjs';

import type { RequestContext } from '../application/request-context.js';
import type { UnitOfWork } from '../application/unit-of-work.js';

/** Methods that only read: their transaction refuses every write. */
const READ_METHODS: ReadonlySet<string | undefined> = new Set(['GET', 'HEAD']);

/**
 * Runs each request that acts for a tenant in one unit of work (ADR 0021): validation, use case
 * and response mapping. Registered globally by `configureApp`.
 *
 * The response is sent once the transaction is committed, so a failed COMMIT is an error, never
 * a success that was not saved. A request without a tenant (health probes, `GET /api/v1/me`) gets no
 * transaction from here: a repository would then throw NoUnitOfWorkError.
 */
export class UnitOfWorkInterceptor implements NestInterceptor {
  constructor(
    private readonly unitOfWork: UnitOfWork,
    private readonly requestContext: RequestContext,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler<unknown>): Observable<unknown> {
    if (this.requestContext.current()?.tenant === undefined) {
      return next.handle();
    }
    const { method } = context.switchToHttp().getRequest<IncomingMessage>();
    return from(
      this.unitOfWork.run(
        // handle() must be called in here: NestJS runs the controller in the asynchronous context
        // of that call, and repositories find their transaction through it.
        () => lastValueFrom(next.handle(), { defaultValue: undefined }),
        { readOnly: READ_METHODS.has(method) },
      ),
    );
  }
}
