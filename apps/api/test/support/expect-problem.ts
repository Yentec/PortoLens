import {
  type ErrorCode,
  PROBLEM_DETAILS_MEDIA_TYPE,
  problemDetailsSchema,
} from '@portolens/contracts';
import type { Response } from 'supertest';
import { expect } from 'vitest';

/**
 * Asserts that the response is exactly a Problem Details one (ADR 0019), identified by the same
 * request identifier as its X-Request-Id header (ADR 0020).
 */
export function expectProblem(response: Response, status: number, code: ErrorCode): void {
  expect(response.status).toBe(status);
  expect(response.headers['content-type']).toContain(PROBLEM_DETAILS_MEDIA_TYPE);
  // strict(): the API must not send members that the contract does not declare (ADR 0015).
  expect(problemDetailsSchema.strict().parse(response.body)).toMatchObject({
    status,
    code,
    requestId: response.headers['x-request-id'],
  });
}
