/**
 * Currencies supported by the application (ADR 0005).
 * The prototype is EUR only; lifting that restriction means adding a code here
 * together with its scale.
 */
export const CURRENCIES = ['EUR'] as const;

export type Currency = (typeof CURRENCIES)[number];

/** Number of decimal places an amount may carry in each currency (ISO 4217 minor unit). */
const SCALES: Readonly<Record<Currency, number>> = {
  EUR: 2,
};

/** Narrows an untrusted value (request body, database row) to a supported currency code. */
export function isCurrency(value: unknown): value is Currency {
  return typeof value === 'string' && (CURRENCIES as readonly string[]).includes(value);
}

/** Decimal places allowed for amounts in `currency` (EUR → 2). */
export function currencyScale(currency: Currency): number {
  return SCALES[currency];
}
