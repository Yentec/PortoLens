import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  type HttpServer,
  Logger,
} from '@nestjs/common';
import { PROBLEM_DETAILS_MEDIA_TYPE } from '@portolens/contracts';

import { toProblem } from './problem.js';

/**
 * Answers every error as Problem Details (RFC 9457, ADR 0019). Registered globally by
 * `configureApp`: NestJS also sends it unknown routes and bodies that cannot be parsed.
 */
@Catch()
export class ProblemDetailsFilter implements ExceptionFilter {
  private readonly logger = new Logger(ProblemDetailsFilter.name);

  constructor(private readonly httpAdapter: HttpServer) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const problem = toProblem(exception);
    if (problem.bug !== undefined) {
      this.logger.error(problem.bug, stackOf(exception));
    }

    const response = host.switchToHttp().getResponse<unknown>();
    if (this.httpAdapter.isHeadersSent(response)) {
      // Too late to change the status: end the response instead of leaving it open.
      this.httpAdapter.end(response);
      return;
    }
    this.httpAdapter.setHeader(response, 'Content-Type', PROBLEM_DETAILS_MEDIA_TYPE);
    this.httpAdapter.reply(response, problem.body, problem.body.status);
  }
}

/**
 * Only the stack (message and frames) reaches the logs, never the error object: PostgreSQL errors
 * carry a `detail` holding row values ("Key (name)=(…) already exists"), that is personal data
 * (ADR 0013).
 */
function stackOf(exception: unknown): string {
  return exception instanceof Error && exception.stack !== undefined
    ? exception.stack
    : `No stack: a value of type ${typeof exception} was thrown`;
}
