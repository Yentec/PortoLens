import { Decimal } from 'decimal.js';

import { type Currency, currencyScale, isCurrency } from './currency.js';
import { PrimitiveError } from './primitive-error.js';

/**
 * Private decimal.js constructor: global settings changed by other code (Prisma bundles
 * decimal.js too) cannot affect Money. Money only adds and subtracts, which are exact as long as
 * results fit in `precision` significant digits; 34 digits is far beyond NUMERIC(19,4).
 * No exponent notation is ever produced.
 */
const ExactDecimal = Decimal.clone({
  precision: 34,
  rounding: Decimal.ROUND_HALF_EVEN,
  toExpNeg: -9e15,
  toExpPos: 9e15,
});

/**
 * Plain decimal notation, optionally negative: no exponent, no "+", no leading zeros,
 * no leading or trailing dot, no spaces or separators.
 */
const AMOUNT_PATTERN = /^-?(0|[1-9]\d*)(\.\d+)?$/;

/** JSON form of a Money in API responses (ADR 0005). */
export interface MoneyJson {
  readonly amount: string;
  readonly currency: Currency;
}

/**
 * An exact amount in one currency (ADR 0005). Signed from the account's point of view
 * (positive = money in). Immutable: every operation returns a new instance.
 *
 * The prototype supports EUR only (M4), so operations do not check that both operands share
 * the same currency. That check must be added to `add`, `subtract`, `compare` and `equals`
 * together with a second currency.
 */
export class Money {
  readonly currency: Currency;
  readonly #value: Decimal;

  private constructor(value: Decimal, currency: Currency) {
    // decimal.js keeps a negative zero ("-0" is negative); a zero amount has no sign.
    this.#value = value.isZero() ? new ExactDecimal(0) : value;
    this.currency = currency;
  }

  /**
   * Parses a decimal string such as "-93.84" (API payload, database NUMERIC value).
   * Only strings are accepted, so a floating-point number can never become an amount.
   *
   * @throws PrimitiveError CURRENCY_UNSUPPORTED (M4), MONEY_INVALID_AMOUNT, MONEY_SCALE_EXCEEDED (M2)
   */
  static of(amount: string, currency: Currency): Money {
    if (!isCurrency(currency)) {
      throw new PrimitiveError('CURRENCY_UNSUPPORTED', 'Unsupported currency.');
    }
    if (typeof amount !== 'string' || !AMOUNT_PATTERN.test(amount)) {
      throw new PrimitiveError('MONEY_INVALID_AMOUNT', 'Amount is not a plain decimal string.');
    }
    const value = new ExactDecimal(amount);
    const scale = currencyScale(currency);
    // decimalPlaces() ignores trailing zeros: "12.3000" (NUMERIC(19,4) output) has one.
    if (value.decimalPlaces() > scale) {
      throw new PrimitiveError(
        'MONEY_SCALE_EXCEEDED',
        `Amount has more than ${scale} decimal places.`,
        { scale },
      );
    }
    return new Money(value, currency);
  }

  static zero(currency: Currency): Money {
    return Money.of('0', currency);
  }

  /** Sum of `amounts`; the currency is required so that an empty list still has one. */
  static sum(currency: Currency, amounts: Iterable<Money>): Money {
    let total = Money.zero(currency);
    for (const amount of amounts) {
      total = total.add(amount);
    }
    return total;
  }

  /** Decimal string with exactly the currency's scale ("-93.84", "5.00"). */
  get amount(): string {
    return this.#value.toFixed(currencyScale(this.currency));
  }

  add(other: Money): Money {
    return new Money(this.#value.plus(other.#value), this.currency);
  }

  subtract(other: Money): Money {
    return new Money(this.#value.minus(other.#value), this.currency);
  }

  negate(): Money {
    return new Money(this.#value.negated(), this.currency);
  }

  abs(): Money {
    return new Money(this.#value.abs(), this.currency);
  }

  /** -1 when this amount is lower than `other`, 0 when equal, 1 when greater. */
  compare(other: Money): -1 | 0 | 1 {
    const result = this.#value.comparedTo(other.#value);
    return result < 0 ? -1 : result > 0 ? 1 : 0;
  }

  /** Same currency and same value ("12.3" equals "12.30"). */
  equals(other: Money): boolean {
    return this.currency === other.currency && this.#value.equals(other.#value);
  }

  isZero(): boolean {
    return this.#value.isZero();
  }

  isPositive(): boolean {
    return this.#value.greaterThan(0);
  }

  isNegative(): boolean {
    return this.#value.lessThan(0);
  }

  toJSON(): MoneyJson {
    return { amount: this.amount, currency: this.currency };
  }

  /** For debugging and test output only ("-93.84 EUR"); never parse it. */
  toString(): string {
    return `${this.amount} ${this.currency}`;
  }
}
