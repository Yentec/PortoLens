import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import {
  MAX_VALIDATION_ERRORS,
  toValidationErrors,
  ValidationFailedError,
} from './validation-failed.error.js';

/** The error the pipe would throw for `input`. */
function failureOf(schema: z.ZodType, input: unknown): ValidationFailedError {
  const result = schema.safeParse(input);
  if (result.success) {
    throw new Error('Expected the input to be invalid.');
  }
  return new ValidationFailedError(toValidationErrors(result.error.issues));
}

describe('ValidationFailedError', () => {
  it('says where and what, with array indexes as numbers', () => {
    const schema = z.strictObject({
      lines: z.array(z.strictObject({ amount: z.string().regex(/^\d+$/) })),
    });

    const { errors } = failureOf(schema, { lines: [{ amount: '1' }, { amount: 'x' }] });

    expect(errors).toEqual([{ path: ['lines', 1, 'amount'], code: 'invalid_format' }]);
  });

  it('gives every unknown key its own error, at its own path', () => {
    const schema = z.strictObject({ line: z.strictObject({}) });

    const { errors } = failureOf(schema, { extra: 1, line: { other: 2, more: 3 } });

    expect(errors).toEqual(
      expect.arrayContaining([
        { path: ['extra'], code: 'unrecognized_keys' },
        { path: ['line', 'other'], code: 'unrecognized_keys' },
        { path: ['line', 'more'], code: 'unrecognized_keys' },
      ]),
    );
    expect(errors).toHaveLength(3);
  });

  it(`keeps the first ${MAX_VALIDATION_ERRORS} errors only`, () => {
    const values = Array.from({ length: 1_000 }, () => 'not a number');

    const { errors } = failureOf(z.array(z.number()), values);

    expect(errors).toHaveLength(MAX_VALIDATION_ERRORS);
    expect(errors[0]).toEqual({ path: [0], code: 'invalid_type' });
  });

  it('keeps neither the messages of Zod nor the values received', () => {
    const schema = z.strictObject({ label: z.string().max(3), kind: z.enum(['A']) });

    const error = failureOf(schema, { label: 'SENTINEL', kind: 'SENTINEL', SENTINELkey: 1 });

    // The key is the only value sent back: at its path, to its own client.
    expect(JSON.stringify(error.errors).replace('"SENTINELkey"', '')).not.toContain('SENTINEL');
    expect(JSON.stringify(error.errors)).not.toMatch(/expected|Invalid|Too big/);
  });
});
