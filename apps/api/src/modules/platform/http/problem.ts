import { STATUS_CODES } from 'node:http';

import { HttpException, HttpStatus } from '@nestjs/common';
import { ERROR_CODES, type ErrorCode, type ProblemDetails } from '@portolens/contracts';
import { DomainError } from '@portolens/primitives';

import { ConcurrentModificationError } from '../application/concurrent-modification.error.js';
import { ConflictError } from '../application/conflict.error.js';
import { DatabaseUnavailableError } from '../application/database-unavailable.error.js';
import { NotFoundError } from '../application/not-found.error.js';
import { UnauthenticatedError } from '../application/unauthenticated.error.js';
import { OriginNotAllowedError } from './check-origin.js';
import { IdempotencyKeyError, type IdempotencyKeyErrorCode } from './idempotency-key.js';
import { IfMatchRequiredError } from './if-match.js';
import { ValidationFailedError } from './validation-failed.error.js';

/** The response body, without the request identifier that the filter adds. */
export type ProblemBody = Omit<ProblemDetails, 'requestId'>;

export interface Problem {
  /** Never anything taken from the exception but a listed code and its params. */
  readonly body: ProblemBody;
  /** What to log when the error is ours (500); undefined when the request is at fault. */
  readonly bug?: string;
}

/**
 * HTTP errors raised by NestJS and Express themselves: unknown route, body that cannot be read.
 * Our own code throws a DomainError or a dedicated error instead, never a bare HttpException; a
 * library that throws one (guards, throttler) gets its entry here, with its own code.
 */
const HTTP_EXCEPTION_CODES: ReadonlyMap<number, ErrorCode> = new Map<number, ErrorCode>([
  [HttpStatus.BAD_REQUEST, 'MALFORMED_REQUEST'],
  [HttpStatus.NOT_FOUND, 'NOT_FOUND'],
  [HttpStatus.PAYLOAD_TOO_LARGE, 'PAYLOAD_TOO_LARGE'],
  [HttpStatus.UNSUPPORTED_MEDIA_TYPE, 'UNSUPPORTED_MEDIA_TYPE'],
  [HttpStatus.TOO_MANY_REQUESTS, 'RATE_LIMITED'],
]);

/** The statuses of the IETF draft on the `Idempotency-Key` header (ADR 0023). */
const IDEMPOTENCY_KEY_STATUSES: Readonly<Record<IdempotencyKeyErrorCode, HttpStatus>> = {
  IDEMPOTENCY_KEY_INVALID: HttpStatus.BAD_REQUEST,
  IDEMPOTENCY_KEY_IN_USE: HttpStatus.CONFLICT,
  IDEMPOTENCY_KEY_REUSED: HttpStatus.UNPROCESSABLE_ENTITY,
};

/**
 * Maps anything thrown while handling a request to its Problem Details response (ADR 0019).
 * What is not recognised is a bug: 500 without any detail for the client.
 */
export function toProblem(exception: unknown): Problem {
  if (exception instanceof DomainError) {
    const code = ERROR_CODES.find((known) => known === exception.code);
    if (code === undefined) {
      // The web app could not translate it: fail here rather than show an unknown code.
      return internalError(`DomainError code ${exception.code} is missing from ERROR_CODES`);
    }
    const status =
      exception instanceof ConflictError ? HttpStatus.CONFLICT : HttpStatus.UNPROCESSABLE_ENTITY;
    return { body: problemDetails(status, code, exception.params) };
  }

  // The request is at fault: the client learns where and what, never the value received.
  if (exception instanceof ValidationFailedError) {
    const body = problemDetails(HttpStatus.BAD_REQUEST, 'VALIDATION_FAILED');
    return { body: { ...body, errors: [...exception.errors] } };
  }

  if (exception instanceof UnauthenticatedError) {
    return { body: problemDetails(HttpStatus.UNAUTHORIZED, 'UNAUTHENTICATED') };
  }

  if (exception instanceof OriginNotAllowedError) {
    return { body: problemDetails(HttpStatus.FORBIDDEN, 'ORIGIN_NOT_ALLOWED') };
  }

  // The same answer as an unknown route: the client learns nothing about what exists.
  if (exception instanceof NotFoundError) {
    return { body: problemDetails(HttpStatus.NOT_FOUND, 'NOT_FOUND') };
  }

  if (exception instanceof IdempotencyKeyError) {
    const { code } = exception;
    return { body: problemDetails(IDEMPOTENCY_KEY_STATUSES[code], code) };
  }

  // The version of an entity (ADR 0038).
  if (exception instanceof IfMatchRequiredError) {
    return { body: problemDetails(HttpStatus.PRECONDITION_REQUIRED, 'IF_MATCH_REQUIRED') };
  }
  if (exception instanceof ConcurrentModificationError) {
    return { body: problemDetails(HttpStatus.PRECONDITION_FAILED, 'CONCURRENT_MODIFICATION') };
  }

  // Not a bug: an outage, logged where it is detected.
  if (exception instanceof DatabaseUnavailableError) {
    return { body: problemDetails(HttpStatus.SERVICE_UNAVAILABLE, 'SERVICE_UNAVAILABLE') };
  }

  if (exception instanceof HttpException) {
    const status = exception.getStatus();
    const code = HTTP_EXCEPTION_CODES.get(status);
    if (code === undefined) {
      return internalError(`HttpException with status ${status} has no error code`);
    }
    return { body: problemDetails(status, code) };
  }

  return internalError('Unexpected error');
}

function internalError(bug: string): Problem {
  return { body: problemDetails(HttpStatus.INTERNAL_SERVER_ERROR, 'INTERNAL_ERROR'), bug };
}

function problemDetails(
  status: number,
  code: ErrorCode,
  params: ProblemDetails['params'] = {},
): ProblemBody {
  return { type: 'about:blank', title: STATUS_CODES[status] ?? 'Error', status, code, params };
}
