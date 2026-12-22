import type { ErrorCode, ProblemDetails } from '@portolens/contracts';
import { describe, expect, it } from 'vitest';

import { ApiError, ApiUnreachableError, UnexpectedResponseError } from './api-errors';
import { retryQuery } from './retry-query';

const apiError = (status: number, code: ErrorCode) =>
  new ApiError({
    type: 'about:blank',
    title: '',
    status,
    code,
    params: {},
    requestId: '',
  } satisfies ProblemDetails);

describe('retryQuery (ADR 0027)', () => {
  it.each([
    ['an API that cannot be reached', new ApiUnreachableError()],
    ['a database outage', apiError(503, 'SERVICE_UNAVAILABLE')],
    ['a failure of the API', apiError(500, 'INTERNAL_ERROR')],
  ])('reads again once after %s', (_label, error) => {
    expect(retryQuery(0, error)).toBe(true);
    expect(retryQuery(1, error)).toBe(false);
  });

  it.each([
    ['an unknown item', apiError(404, 'NOT_FOUND')],
    ['a rate limit, which more requests would not help', apiError(429, 'RATE_LIMITED')],
    ['an answer that breaks its contract', new UnexpectedResponseError(200)],
    ['a bug', new Error('unexpected')],
  ])('does not read again after %s', (_label, error) => {
    expect(retryQuery(0, error)).toBe(false);
  });
});
