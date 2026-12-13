import { describe, expect, it } from 'vitest';

import { problemDetailsSchema } from './problem-details.js';

const PROBLEM = {
  type: 'about:blank',
  title: 'Unprocessable Entity',
  status: 422,
  code: 'MONEY_SCALE_EXCEEDED',
  params: { scale: 2 },
};

describe('problemDetailsSchema', () => {
  it('accepts the error response of the API', () => {
    expect(problemDetailsSchema.parse(PROBLEM)).toEqual(PROBLEM);
  });

  it.each([
    ['an unknown code, which the web app could not translate', { ...PROBLEM, code: 'UNKNOWN' }],
    ['missing params', { ...PROBLEM, params: undefined }],
    ['nested params', { ...PROBLEM, params: { scale: { max: 2 } } }],
    ['a success status', { ...PROBLEM, status: 200 }],
    ['another problem type', { ...PROBLEM, type: 'https://example.com/problem' }],
    ['the default error body of NestJS', { statusCode: 404, message: 'Cannot GET /' }],
  ])('rejects %s', (_label, body) => {
    expect(problemDetailsSchema.safeParse(body).success).toBe(false);
  });

  it('drops unknown members, so the API can add one without breaking older clients', () => {
    expect(problemDetailsSchema.parse({ ...PROBLEM, extra: 'x' })).toEqual(PROBLEM);
  });
});
