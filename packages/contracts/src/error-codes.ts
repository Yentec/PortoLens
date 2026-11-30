import { PRIMITIVE_ERROR_CODES } from '@portolens/primitives';

/**
 * Every error `code` the API may return in a Problem Details response (ADR 0011, ADR 0014).
 * The web app translates each one as `errors.<CODE>` and checks that none is missing.
 *
 * For now: the codes of @portolens/primitives. Module codes (CONCURRENT_MODIFICATION,
 * IDEMPOTENCY_KEY_REUSED…) join this list together with the code that raises them.
 */
export const ERROR_CODES = [...PRIMITIVE_ERROR_CODES] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];
