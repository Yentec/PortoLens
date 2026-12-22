import { describe, expect, it } from 'vitest';

import { problemDetailsSchema } from './problem-details.js';

const PROBLEM = {
  type: 'about:blank',
  title: 'Unprocessable Entity',
  status: 422,
  code: 'MONEY_SCALE_EXCEEDED',
  params: { scale: 2 },
  requestId: '0193c4f2-7a1e-7c3d-9f00-2b8e5a6d4c10',
};

describe('problemDetailsSchema', () => {
  it('accepts the error response of the API', () => {
    expect(problemDetailsSchema.parse(PROBLEM)).toEqual(PROBLEM);
  });

  it.each([
    ['an unknown code, which the web app could not translate', { ...PROBLEM, code: 'UNKNOWN' }],
    ['missing params', { ...PROBLEM, params: undefined }],
    ['a missing request identifier', { ...PROBLEM, requestId: undefined }],
    ['a request identifier that is not a UUID', { ...PROBLEM, requestId: 'abc' }],
    ['nested params', { ...PROBLEM, params: { scale: { max: 2 } } }],
    ['a success status', { ...PROBLEM, status: 200 }],
    ['another problem type', { ...PROBLEM, type: 'https://example.com/problem' }],
    ['the default error body of NestJS', { statusCode: 404, message: 'Cannot GET /' }],
  ])('rejects %s', (_label, body) => {
    expect(problemDetailsSchema.safeParse(body).success).toBe(false);
  });

  it('accepts the errors of a request that failed validation', () => {
    const problem = {
      ...PROBLEM,
      status: 400,
      code: 'VALIDATION_FAILED',
      params: {},
      errors: [{ path: ['lines', 0, 'amount'], code: 'invalid_format' }],
    };

    expect(problemDetailsSchema.parse(problem)).toEqual(problem);
  });

  it('rejects validation errors that the web app could not read', () => {
    const problem = { ...PROBLEM, errors: [{ path: 'amount', code: 'invalid_format' }] };

    expect(problemDetailsSchema.safeParse(problem).success).toBe(false);
  });

  it('drops unknown members, so the API can add one without breaking older clients', () => {
    expect(problemDetailsSchema.parse({ ...PROBLEM, extra: 'x' })).toEqual(PROBLEM);
  });
});
