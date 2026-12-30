import { PRIMITIVE_ERROR_CODES } from '@portolens/primitives';

/**
 * Every error `code` the API may return in a Problem Details response (ADR 0011, 0014, 0019).
 * The web app translates each one as `errors.<CODE>` and checks that none is missing.
 *
 * A code joins this list together with the code that raises it, never in advance: modules add
 * theirs (WORKSPACE_ALREADY_EXISTS…) when they need them.
 */
export const ERROR_CODES = [
  // Raised by the HTTP layer of the API, whatever the endpoint.
  'CONCURRENT_MODIFICATION',
  'IDEMPOTENCY_KEY_IN_USE',
  'IDEMPOTENCY_KEY_INVALID',
  'IDEMPOTENCY_KEY_REUSED',
  'IF_MATCH_REQUIRED',
  'INTERNAL_ERROR',
  'MALFORMED_REQUEST',
  'NOT_FOUND',
  'ORIGIN_NOT_ALLOWED',
  'PAYLOAD_TOO_LARGE',
  'RATE_LIMITED',
  'SERVICE_UNAVAILABLE',
  'UNAUTHENTICATED',
  'UNSUPPORTED_MEDIA_TYPE',
  'VALIDATION_FAILED',
  // Business rules: one list per package or module.
  // Accounts and sessions (ADR 0033).
  'EMAIL_NOT_VERIFIED',
  'INVALID_CREDENTIALS',
  'PASSWORD_BREACHED',
  'RESET_TOKEN_INVALID',
  'VERIFICATION_TOKEN_INVALID',
  // Workspaces (ADR 0035).
  'WORKSPACE_ALREADY_EXISTS',
  // Accounts of the ledger and their opening (ADR 0041).
  'ACCOUNT_ARCHIVED',
  'ACCOUNT_NAME_TAKEN',
  'ARCHIVED_ACCOUNT_NAME_TAKEN',
  'DATE_IN_FUTURE',
  'OPENING_AFTER_FIRST_ENTRY',
  // Categories (ADR 0040).
  'ARCHIVED_CATEGORY_NAME_TAKEN',
  'CATEGORY_KIND_LOCKED',
  'CATEGORY_NAME_TAKEN',
  // Transactions (ADR 0045).
  'AMOUNT_ZERO',
  'CATEGORY_ARCHIVED',
  'DATE_BEFORE_OPENING',
  'LINES_NOT_BALANCED',
  'OPENING_NOT_VOIDABLE',
  'OPERATION_VOIDED',
  'TRANSACTION_ON_INVESTMENT_ACCOUNT',
  ...PRIMITIVE_ERROR_CODES,
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];
