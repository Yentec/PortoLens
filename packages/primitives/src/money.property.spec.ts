import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { Money } from './money.js';

/**
 * Property tests: Money is checked against an exact oracle, integer cents as bigint.
 * Generated amounts cover the whole NUMERIC(19,4) range in EUR (|amount| < 10^15, 2 decimals);
 * fast-check also biases towards small values and boundaries (0, ±1 cent, extremes).
 */

const MAX_CENTS = 10n ** 17n - 1n;
const cents = fc.bigInt({ min: -MAX_CENTS, max: MAX_CENTS });

/** Reference formatting of integer cents: -9384n → "-93.84". */
function formatCents(value: bigint): string {
  const sign = value < 0n ? '-' : '';
  const absolute = value < 0n ? -value : value;
  const units = absolute / 100n;
  const fraction = (absolute % 100n).toString().padStart(2, '0');
  return `${sign}${units}.${fraction}`;
}

const eurFromCents = (value: bigint): Money => Money.of(formatCents(value), 'EUR');
const money = cents.map(eurFromCents);

describe('Money properties', () => {
  it('reads back its own amount unchanged (round trip)', async () => {
    await fc.assert(
      fc.property(money, (value) => {
        const copy = Money.of(value.amount, value.currency);
        expect(copy.equals(value)).toBe(true);
        expect(copy.amount).toBe(value.amount);
      }),
    );
  });

  it('formats every amount with exactly the currency scale', async () => {
    await fc.assert(
      fc.property(cents, (value) => {
        expect(eurFromCents(value).amount).toBe(formatCents(value));
      }),
    );
  });

  it('M2: reads the 4-decimal NUMERIC(19,4) form of an amount as the same amount', async () => {
    await fc.assert(
      fc.property(money, (value) => {
        expect(Money.of(`${value.amount}00`, 'EUR').equals(value)).toBe(true);
      }),
    );
  });

  it('adds and subtracts exactly, like integer cents', async () => {
    await fc.assert(
      fc.property(cents, cents, (a, b) => {
        expect(eurFromCents(a).add(eurFromCents(b)).amount).toBe(formatCents(a + b));
        expect(eurFromCents(a).subtract(eurFromCents(b)).amount).toBe(formatCents(a - b));
      }),
    );
  });

  it('adds commutatively and associatively', async () => {
    await fc.assert(
      fc.property(money, money, money, (a, b, c) => {
        expect(a.add(b).equals(b.add(a))).toBe(true);
        expect(
          a
            .add(b)
            .add(c)
            .equals(a.add(b.add(c))),
        ).toBe(true);
      }),
    );
  });

  it('cancels an amount with its opposite and subtracts as adding the opposite', async () => {
    await fc.assert(
      fc.property(money, money, (a, b) => {
        expect(a.add(a.negate()).isZero()).toBe(true);
        expect(a.subtract(b).equals(a.add(b.negate()))).toBe(true);
        expect(a.negate().negate().equals(a)).toBe(true);
      }),
    );
  });

  it('never gives a negative absolute value', async () => {
    await fc.assert(
      fc.property(money, (value) => {
        expect(value.abs().isNegative()).toBe(false);
        expect(value.abs().equals(value.negate().abs())).toBe(true);
      }),
    );
  });

  it('sums a list exactly, whatever the order of its items', async () => {
    const listAndShuffle = fc
      .array(cents, { maxLength: 20 })
      .chain((values) =>
        fc.tuple(
          fc.constant(values),
          fc.shuffledSubarray(values, { minLength: values.length, maxLength: values.length }),
        ),
      );

    await fc.assert(
      fc.property(listAndShuffle, ([values, shuffled]) => {
        const expected = formatCents(values.reduce((total, value) => total + value, 0n));
        expect(Money.sum('EUR', values.map(eurFromCents)).amount).toBe(expected);
        expect(Money.sum('EUR', shuffled.map(eurFromCents)).amount).toBe(expected);
      }),
    );
  });

  it('compares and tests equality like integer cents', async () => {
    await fc.assert(
      fc.property(cents, cents, (a, b) => {
        const expected = a < b ? -1 : a > b ? 1 : 0;
        expect(eurFromCents(a).compare(eurFromCents(b))).toBe(expected);
        expect(eurFromCents(a).equals(eurFromCents(b))).toBe(a === b);
      }),
    );
  });

  it('gives the sign of integer cents', async () => {
    await fc.assert(
      fc.property(cents, (value) => {
        const amount = eurFromCents(value);
        expect(amount.isPositive()).toBe(value > 0n);
        expect(amount.isNegative()).toBe(value < 0n);
        expect(amount.isZero()).toBe(value === 0n);
      }),
    );
  });
});
