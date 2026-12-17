import { z } from 'zod';

/**
 * Codes of the Zod issues, as the API returns them in a `VALIDATION_FAILED` response (ADR 0022).
 * A test fails the type check when Zod adds or removes one.
 */
export const VALIDATION_ISSUE_CODES = [
  'custom',
  'invalid_element',
  'invalid_format',
  'invalid_key',
  'invalid_type',
  'invalid_union',
  'invalid_value',
  'not_multiple_of',
  'too_big',
  'too_small',
  'unrecognized_keys',
] as const;

export type ValidationIssueCode = (typeof VALIDATION_ISSUE_CODES)[number];

/**
 * One invalid value of a request: where it is and what is wrong with it. Never a message, nor the
 * value received.
 */
export const validationErrorSchema = z.object({
  /** Property names and array indexes from the root of the input, e.g. `["lines", 0, "amount"]`. */
  path: z.array(z.union([z.string(), z.int().nonnegative()])),
  code: z.enum(VALIDATION_ISSUE_CODES),
});

export type ValidationError = z.infer<typeof validationErrorSchema>;
