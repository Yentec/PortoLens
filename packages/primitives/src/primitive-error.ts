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

export type PrimitiveErrorParams = Readonly<Record<string, string | number>>;

/**
 * A value rejected by a primitive (Money, CalendarDate…). The API maps it to a Problem Details
 * response carrying `code` and `params`; the message is for developers and logs only.
 *
 * Messages never include the rejected value: amounts are personal financial data and must not
 * reach the logs.
 */
export class PrimitiveError extends Error {
  readonly code: PrimitiveErrorCode;
  readonly params: PrimitiveErrorParams;

  constructor(code: PrimitiveErrorCode, message: string, params: PrimitiveErrorParams = {}) {
    super(message);
    this.name = 'PrimitiveError';
    this.code = code;
    this.params = params;
  }
}
