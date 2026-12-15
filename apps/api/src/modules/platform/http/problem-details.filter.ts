import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  type HttpServer,
  Logger,
} from '@nestjs/common';
import { PROBLEM_DETAILS_MEDIA_TYPE } from '@portolens/contracts';

import { describeError } from '../application/describe-error.js';
import { RequestContext } from '../application/request-context.js';
import { toProblem } from './problem.js';

/**
 * Answers every error as Problem Details (RFC 9457, ADR 0019). Registered globally by
 * `configureApp`: NestJS also sends it unknown routes and bodies that cannot be parsed.
 */
@Catch()
export class ProblemDetailsFilter implements ExceptionFilter {
  private readonly logger = new Logger(ProblemDetailsFilter.name);

  constructor(
    private readonly httpAdapter: HttpServer,
    private readonly requestContext: RequestContext,
  ) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const problem = toProblem(exception);
    if (problem.bug !== undefined) {
      // Never the exception itself, nor its message: they may hold personal data (ADR 0013).
      const { summary, frames } = describeError(exception);
      this.logger.error(`${problem.bug}: ${summary}`, frames);
    }

    const response = host.switchToHttp().getResponse<unknown>();
    if (this.httpAdapter.isHeadersSent(response)) {
      // Too late to change the status: end the response instead of leaving it open.
      this.httpAdapter.end(response);
      return;
    }
    this.httpAdapter.setHeader(response, 'Content-Type', PROBLEM_DETAILS_MEDIA_TYPE);
    // The same identifier as the X-Request-Id header: the user can quote it to the support.
    const body = { ...problem.body, requestId: this.requestContext.requestId };
    this.httpAdapter.reply(response, body, body.status);
  }
}
