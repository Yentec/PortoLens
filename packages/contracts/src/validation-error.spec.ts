import { describe, expect, expectTypeOf, it } from 'vitest';
import type { z } from 'zod';

import { type ValidationIssueCode, validationErrorSchema } from './validation-error.js';

describe('validationErrorSchema', () => {
  it('lists exactly the issue codes of Zod (checked by the type check)', () => {
    expectTypeOf<ValidationIssueCode>().toEqualTypeOf<z.core.$ZodIssue['code']>();
  });

  it('accepts a path of property names and array indexes', () => {
    const error = { path: ['lines', 0, 'amount'], code: 'invalid_format' };

    expect(validationErrorSchema.parse(error)).toEqual(error);
  });

  it.each([
    ['an unknown code', { path: [], code: 'too_long' }],
    ['a negative index', { path: [-1], code: 'too_big' }],
    ['a missing path', { code: 'too_big' }],
  ])('rejects %s', (_label, error) => {
    expect(validationErrorSchema.safeParse(error).success).toBe(false);
  });
});
