import type { ValidationError } from '@portolens/contracts';
import type { z } from 'zod';

/**
 * Most errors in one response. A 100 kB body can hold thousands of invalid values: the response
 * would be larger than the request, and the first ones are enough to fix it.
 */
export const MAX_VALIDATION_ERRORS = 50;

/**
 * A request input does not match its schema: 400 VALIDATION_FAILED (`platform/http/problem.ts`),
 * with where and what, never the message of Zod nor the value received (ADR 0022).
 */
export class ValidationFailedError extends Error {
  override readonly name = 'ValidationFailedError';

  readonly errors: readonly ValidationError[];

  constructor(errors: readonly ValidationError[]) {
    super('The request does not match its schema.');
    this.errors = errors.slice(0, MAX_VALIDATION_ERRORS);
  }
}

/** The issues of Zod, without their messages: where and what only. */
export function toValidationErrors(issues: readonly z.core.$ZodIssue[]): ValidationError[] {
  return issues.flatMap((issue): ValidationError[] => {
    const path = issue.path.map(toPathSegment);
    if (issue.code === 'unrecognized_keys') {
      // Zod reports them all at the path of their object: one error each, at its own path.
      return issue.keys.map((key) => ({ path: [...path, key], code: issue.code }));
    }
    return [{ path, code: issue.code }];
  });
}

/** Array indexes stay numbers; a symbol key, which JSON cannot carry anyway, becomes text. */
function toPathSegment(segment: PropertyKey): string | number {
  return typeof segment === 'symbol' ? String(segment) : segment;
}
