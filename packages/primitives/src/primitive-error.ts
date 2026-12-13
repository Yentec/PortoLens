import { DomainError, type DomainErrorParams } from './domain-error.js';

/**
 * Stable codes of the errors raised by @portolens/primitives, translated by the web app as
 * `errors.<CODE>`. A runtime list (not only a type) so that the contracts can expose every code
 * the API may return and the web app can check that each one is translated.
 */
export const PRIMITIVE_ERROR_CODES = [
  'CALENDAR_DATE_INVALID',
  'CURRENCY_UNSUPPORTED',
  'MONEY_INVALID_AMOUNT',
  'MONEY_SCALE_EXCEEDED',
  'TIME_ZONE_INVALID',
] as const;

export type PrimitiveErrorCode = (typeof PRIMITIVE_ERROR_CODES)[number];

export type PrimitiveErrorParams = DomainErrorParams;

/**
 * A value rejected by a primitive (Money, CalendarDate…). Like any DomainError, the API maps it to
 * a Problem Details response carrying `code` and `params`, and its message never includes the
 * rejected value.
 */
export class PrimitiveError extends DomainError<PrimitiveErrorCode> {
  constructor(code: PrimitiveErrorCode, message: string, params: PrimitiveErrorParams = {}) {
    super(code, message, params);
    this.name = 'PrimitiveError';
  }
}
