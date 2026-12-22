import type { ErrorCode } from '@portolens/contracts';

/** Request header of every POST made for a tenant (ADR 0023), in lower case as Node.js gives it. */
export const IDEMPOTENCY_KEY_HEADER = 'idempotency-key';

export type IdempotencyKeyErrorCode = Extract<ErrorCode, `IDEMPOTENCY_KEY_${string}`>;

/** The request cannot be run under its idempotency key (`platform/http/problem.ts`). */
export class IdempotencyKeyError extends Error {
  override readonly name = 'IdempotencyKeyError';

  constructor(readonly code: IdempotencyKeyErrorCode) {
    super(`The request was refused: ${code}.`);
  }
}

/** A Structured Field String (RFC 9651), hence the quotes, that holds a UUID. */
const QUOTED_UUID = /^"([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})"$/i;

/** @throws IdempotencyKeyError IDEMPOTENCY_KEY_INVALID when the header is missing or malformed. */
export function parseIdempotencyKey(header: string | string[] | undefined): string {
  const key = typeof header === 'string' ? QUOTED_UUID.exec(header)?.[1] : undefined;
  if (key === undefined) {
    throw new IdempotencyKeyError('IDEMPOTENCY_KEY_INVALID');
  }
  return key;
}
