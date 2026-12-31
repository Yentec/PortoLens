import { CURRENCIES, type Currency, currencyScale, Money } from '@portolens/primitives';
import { z } from 'zod';

/** Digits before the decimal point of an amount that the API receives: 999,999,999,999.99 at most (M5). */
const AMOUNT_INTEGER_DIGITS = 12;

/**
 * Stricter than `Money.of`, which also reads the `12.3000` of the database: here `12.300` may well be
 * twelve thousand three hundred, typed with a thousands separator.
 */
const AMOUNT_PATTERN = new RegExp(
  `^-?(0|[1-9]\\d{0,${AMOUNT_INTEGER_DIGITS - 1}})(\\.\\d{1,${currencyScale('EUR')}})?$`,
);

/**
 * An amount in a request, such as `-93.84` (ADR 0039). It has no currency: the one of its account
 * applies, which is EUR (M4). The controller turns it into a `Money`.
 */
export const amountSchema = z.string().regex(AMOUNT_PATTERN, { abort: true });

/** The amount of an entry or a line, which moves something (M1). Not the one of an opening. */
export const nonZeroAmountSchema = amountSchema.refine((amount) => /[1-9]/.test(amount));

/**
 * An amount in an answer (ADR 0005), exactly as `Money` writes it: `5.00`, never `5`. It has no upper
 * limit: a balance adds up amounts.
 */
export const moneySchema = z
  .object({ amount: z.string(), currency: z.enum(CURRENCIES) })
  .refine(({ amount, currency }) => isWrittenByMoney(amount, currency), { path: ['amount'] });

function isWrittenByMoney(amount: string, currency: Currency): boolean {
  try {
    return Money.of(amount, currency).amount === amount;
  } catch {
    return false;
  }
}
