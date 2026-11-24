import { describe, expect, it } from 'vitest';

import type { Currency } from './currency.js';
import { Money } from './money.js';
import { PrimitiveError, type PrimitiveErrorCode } from './primitive-error.js';

const eur = (amount: string): Money => Money.of(amount, 'EUR');

function catchPrimitiveError(action: () => unknown): PrimitiveError {
  try {
    action();
  } catch (error) {
    if (error instanceof PrimitiveError) {
      return error;
    }
    throw error;
  }
  throw new Error('Expected a PrimitiveError, but nothing was thrown.');
}

function expectRejected(action: () => unknown, code: PrimitiveErrorCode): PrimitiveError {
  const error = catchPrimitiveError(action);
  expect(error.code).toBe(code);
  return error;
}

describe('Money', () => {
  describe('parsing', () => {
    it.each([
      ['-93.84', '-93.84'],
      ['5', '5.00'],
      ['0.5', '0.50'],
      ['1234567.80', '1234567.80'],
    ])('reads %s as %s', (input, expected) => {
      expect(eur(input).amount).toBe(expected);
    });

    it.each([
      ['an empty string', ''],
      ['a leading space', ' 1'],
      ['a trailing space', '1 '],
      ['a plus sign', '+1'],
      ['a double minus', '--1'],
      ['a trailing dot', '1.'],
      ['a leading dot', '.5'],
      ['exponent notation', '1e3'],
      ['a decimal comma', '1,50'],
      ['a thousands separator', '1 000'],
      ['a leading zero', '01'],
      ['hexadecimal', '0x10'],
      ['NaN', 'NaN'],
      ['Infinity', 'Infinity'],
    ])('rejects %s', (_label, input) => {
      expectRejected(() => eur(input), 'MONEY_INVALID_AMOUNT');
    });

    it('rejects a number, so a floating-point value never becomes an amount', () => {
      expectRejected(() => Money.of(0.1 as unknown as string, 'EUR'), 'MONEY_INVALID_AMOUNT');
    });

    it('M2: rejects more decimal places than the currency scale', () => {
      const error = expectRejected(() => eur('1.234'), 'MONEY_SCALE_EXCEEDED');
      expect(error.params).toEqual({ scale: 2 });
    });

    it('M2: rejects a sub-cent amount instead of rounding it', () => {
      expectRejected(() => eur('0.001'), 'MONEY_SCALE_EXCEEDED');
    });

    it('M2: accepts trailing zeros beyond the scale (NUMERIC(19,4) output)', () => {
      expect(eur('12.3000').amount).toBe('12.30');
    });

    it('M4: rejects an unsupported currency', () => {
      expectRejected(() => Money.of('1.00', 'USD' as Currency), 'CURRENCY_UNSUPPORTED');
    });

    it('never puts the rejected amount in the error message (no financial data in logs)', () => {
      const error = catchPrimitiveError(() => eur('987654.321'));
      expect(error.message).not.toContain('987654');
    });
  });

  describe('zero', () => {
    it.each(['-0', '-0.00', '0', '0.00'])('treats %s as an unsigned zero', (input) => {
      const zero = eur(input);
      expect(zero.isZero()).toBe(true);
      expect(zero.isNegative()).toBe(false);
      expect(zero.isPositive()).toBe(false);
      expect(zero.amount).toBe('0.00');
    });

    it('returns an unsigned zero when an amount cancels out', () => {
      const result = eur('-42.10').add(eur('42.10'));
      expect(result.isNegative()).toBe(false);
      expect(result.amount).toBe('0.00');
    });

    it('creates a zero amount in a currency', () => {
      expect(Money.zero('EUR').toJSON()).toEqual({ amount: '0.00', currency: 'EUR' });
    });
  });

  describe('arithmetic', () => {
    it('adds exactly where floating point fails (0.1 + 0.2)', () => {
      expect(eur('0.10').add(eur('0.20')).amount).toBe('0.30');
    });

    it('adds exactly beyond the precision of a float', () => {
      expect(eur('999999999999999.99').add(eur('0.01')).amount).toBe('1000000000000000.00');
    });

    it('subtracts', () => {
      expect(eur('10.00').subtract(eur('25.50')).amount).toBe('-15.50');
    });

    it('negates (opposite amounts of a transfer)', () => {
      expect(eur('93.84').negate().amount).toBe('-93.84');
      expect(eur('-93.84').negate().amount).toBe('93.84');
    });

    it('takes the absolute value', () => {
      expect(eur('-93.84').abs().amount).toBe('93.84');
      expect(eur('93.84').abs().amount).toBe('93.84');
    });

    it('sums a list of amounts', () => {
      const total = Money.sum('EUR', [eur('-50.00'), eur('-30.25'), eur('-13.59')]);
      expect(total.amount).toBe('-93.84');
    });

    it('sums an empty list to zero in the given currency', () => {
      expect(Money.sum('EUR', []).toJSON()).toEqual({ amount: '0.00', currency: 'EUR' });
    });

    it('never changes an existing instance', () => {
      const original = eur('10.00');
      original.add(eur('5.00'));
      original.negate();
      expect(original.amount).toBe('10.00');
    });
  });

  describe('comparison', () => {
    it.each([
      ['-1.00', '2.00', -1],
      ['2.00', '2.00', 0],
      ['2.01', '2.00', 1],
    ] as const)('compares %s with %s as %i', (left, right, expected) => {
      expect(eur(left).compare(eur(right))).toBe(expected);
    });

    it('treats equal values as equal whatever their notation', () => {
      expect(eur('12.3').equals(eur('12.30'))).toBe(true);
      expect(eur('12.3').equals(eur('12.31'))).toBe(false);
    });

    it.each([
      ['-0.01', false, true],
      ['0.01', true, false],
    ])('gives the sign of %s', (input, positive, negative) => {
      expect(eur(input).isPositive()).toBe(positive);
      expect(eur(input).isNegative()).toBe(negative);
      expect(eur(input).isZero()).toBe(false);
    });
  });

  describe('serialisation', () => {
    it('serialises to the API format of ADR 0005', () => {
      expect(JSON.stringify(eur('-93.84'))).toBe('{"amount":"-93.84","currency":"EUR"}');
    });

    it('prints amount and currency for debugging', () => {
      expect(String(eur('-93.84'))).toBe('-93.84 EUR');
    });
  });
});
