import {
  BadRequestException,
  ForbiddenException,
  InternalServerErrorException,
  NotFoundException,
  PayloadTooLargeException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import { ThrottlerException } from '@nestjs/throttler';
import { problemDetailsSchema } from '@portolens/contracts';
import { DomainError, PrimitiveError } from '@portolens/primitives';
import { describe, expect, it } from 'vitest';

import { ConcurrentModificationError } from '../application/concurrent-modification.error.js';
import { ConflictError } from '../application/conflict.error.js';
import { DatabaseUnavailableError } from '../application/database-unavailable.error.js';
import { NotFoundError } from '../application/not-found.error.js';
import { UnauthenticatedError } from '../application/unauthenticated.error.js';
import { OriginNotAllowedError } from './check-origin.js';
import { IdempotencyKeyError } from './idempotency-key.js';
import { IfMatchRequiredError } from './if-match.js';
import { toProblem } from './problem.js';
import { ValidationFailedError } from './validation-failed.error.js';
import { UncheckedVersionError } from './version.interceptor.js';
import { UnvalidatedInputError } from './zod-validation.pipe.js';

class UnlistedRuleError extends DomainError {}

class ExampleConflictError extends ConflictError {}

const INTERNAL_ERROR = {
  type: 'about:blank',
  title: 'Internal Server Error',
  status: 500,
  code: 'INTERNAL_ERROR',
  params: {},
};

describe('toProblem', () => {
  it('maps a business rule to 422 with its code and params', () => {
    const error = new PrimitiveError('MONEY_SCALE_EXCEEDED', 'Too many decimals.', { scale: 2 });

    expect(toProblem(error)).toEqual({
      body: {
        type: 'about:blank',
        title: 'Unprocessable Entity',
        status: 422,
        code: 'MONEY_SCALE_EXCEEDED',
        params: { scale: 2 },
      },
    });
  });

  it('treats a business rule whose code is not in ERROR_CODES as a bug', () => {
    const problem = toProblem(new UnlistedRuleError('RULE_NOBODY_LISTED', 'A rule is broken.'));

    expect(problem.body).toEqual(INTERNAL_ERROR);
    expect(problem.bug).toContain('RULE_NOBODY_LISTED');
  });

  it.each([
    [new BadRequestException(), 400, 'MALFORMED_REQUEST'],
    [new NotFoundException(), 404, 'NOT_FOUND'],
    [new PayloadTooLargeException(), 413, 'PAYLOAD_TOO_LARGE'],
    [new UnsupportedMediaTypeException(), 415, 'UNSUPPORTED_MEDIA_TYPE'],
    [new ThrottlerException(), 429, 'RATE_LIMITED'],
    [new ExampleConflictError('WORKSPACE_ALREADY_EXISTS', ''), 409, 'WORKSPACE_ALREADY_EXISTS'],
    [new UnauthenticatedError(), 401, 'UNAUTHENTICATED'],
    [new OriginNotAllowedError(), 403, 'ORIGIN_NOT_ALLOWED'],
    [new NotFoundError(), 404, 'NOT_FOUND'],
    [new DatabaseUnavailableError(), 503, 'SERVICE_UNAVAILABLE'],
    [new IdempotencyKeyError('IDEMPOTENCY_KEY_INVALID'), 400, 'IDEMPOTENCY_KEY_INVALID'],
    [new IdempotencyKeyError('IDEMPOTENCY_KEY_IN_USE'), 409, 'IDEMPOTENCY_KEY_IN_USE'],
    [new IdempotencyKeyError('IDEMPOTENCY_KEY_REUSED'), 422, 'IDEMPOTENCY_KEY_REUSED'],
    [new IfMatchRequiredError(), 428, 'IF_MATCH_REQUIRED'],
    [new ConcurrentModificationError(), 412, 'CONCURRENT_MODIFICATION'],
  ])('maps %s to its status and code, without logging it', (exception, status, code) => {
    const problem = toProblem(exception);

    expect(problem.body).toMatchObject({ status, code, params: {} });
    expect(problem.bug).toBeUndefined();
  });

  it('maps a request that failed validation to 400 with its errors, without logging it', () => {
    const problem = toProblem(
      new ValidationFailedError([{ path: ['label'], code: 'invalid_type' }]),
    );

    expect(problem).toEqual({
      body: {
        type: 'about:blank',
        title: 'Bad Request',
        status: 400,
        code: 'VALIDATION_FAILED',
        params: {},
        errors: [{ path: ['label'], code: 'invalid_type' }],
      },
    });
  });

  it.each([
    ['an input without a Zod DTO, which no request can fix', new UnvalidatedInputError('body')],
    ['a route that does not check the version', new UncheckedVersionError()],
    ['an HttpException without an error code', new ForbiddenException()],
    ['a 5xx HttpException', new InternalServerErrorException()],
    ['any other error', new Error('unexpected')],
    [
      'an error whose `code` happens to be listed',
      Object.assign(new Error(), { code: 'NOT_FOUND' }),
    ],
    ['a thrown string', 'unexpected'],
    ['undefined', undefined],
  ])('maps %s to 500 and reports it as a bug', (_label, exception) => {
    const problem = toProblem(exception);

    expect(problem.body).toEqual(INTERNAL_ERROR);
    expect(problem.bug).toBeDefined();
  });

  it('never copies the message of an exception into the body', () => {
    for (const exception of [
      new Error('SENTINEL'),
      new NotFoundException('SENTINEL'),
      new ForbiddenException('SENTINEL'),
      new PrimitiveError('MONEY_INVALID_AMOUNT', 'SENTINEL'),
    ]) {
      const { body } = toProblem(exception);

      expect(JSON.stringify(body)).not.toContain('SENTINEL');
      expect(problemDetailsSchema.omit({ requestId: true }).strict().safeParse(body).success).toBe(
        true,
      );
    }
  });
});
