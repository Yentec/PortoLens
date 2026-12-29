import { Money } from '@portolens/primitives';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { amountSchema, moneySchema } from './money.js';

const MAX = '999999999999.99';

describe('amountSchema (ADR 0039)', () => {
  it.each(['0', '-0', '5', '12.3', '12.30', '-93.84', '0.01', MAX, `-${MAX}`])(
    'accepts %s, as it is',
    (amount) => {
      expect(amountSchema.parse(amount)).toBe(amount);
    },
  );

  it.each([
    ['M2: three decimals', '12.345'],
    ['M2: three decimals that end with a zero, maybe a thousands separator', '12.300'],
    ['M5: thirteen digits before the point', '1000000000000'],
    ['M5: thirteen digits before the point, below zero', '-1000000000000'],
    ['a comma', '12,30'],
    ['a thousands separator', '1 234.56'],
    ['a plus sign', '+5'],
    ['a leading zero', '05'],
    ['an exponent', '1e3'],
    ['no digit before the point', '.5'],
    ['no digit after the point', '5.'],
    ['a space', ' 5'],
    ['a line break', '5\n'],
    ['nothing', ''],
  ])('%s: refused', (_label, amount) => {
    expect(amountSchema.safeParse(amount).error?.issues).toMatchObject([
      { path: [], code: 'invalid_format' },
    ]);
  });

  it('refuses a number, which would not be exact', () => {
    expect(amountSchema.safeParse(12.3).error?.issues).toMatchObject([{ code: 'invalid_type' }]);
  });

  it('accepts only what Money reads', async () => {
    await fc.assert(
      fc.property(fc.stringMatching(/^-?\d{0,14}(\.\d{0,4})?$/), (text) => {
        fc.pre(amountSchema.safeParse(text).success);
        expect(() => Money.of(text, 'EUR')).not.toThrow();
      }),
    );
  });

  it('M5: accepts every amount up to the limit', async () => {
    const maxCents = 10n ** 14n - 1n;

    await fc.assert(
      fc.property(fc.bigInt({ min: -maxCents, max: maxCents }), (cents) => {
        expect(amountSchema.safeParse(moneyOfCents(cents).amount).success).toBe(true);
      }),
    );
  });
});

describe('moneySchema (ADR 0039)', () => {
  it('accepts every amount that Money writes, beyond the limit of a request too', async () => {
    await fc.assert(
      fc.property(fc.bigInt({ min: -(10n ** 20n), max: 10n ** 20n }), (cents) => {
        const money = moneyOfCents(cents).toJSON();

        expect(moneySchema.parse(money)).toEqual(money);
      }),
    );
  });

  it.each([
    ['M2: three decimals', '5.000'],
    ['one decimal', '5.0'],
    ['no decimal', '5'],
    ['a zero below zero', '-0.00'],
    ['a text that is not an amount', 'NaN'],
  ])('%s: refused', (_label, amount) => {
    expect(moneySchema.safeParse({ amount, currency: 'EUR' }).error?.issues).toMatchObject([
      { path: ['amount'], code: 'custom' },
    ]);
  });

  it('M4: refuses another currency than EUR', () => {
    expect(moneySchema.safeParse({ amount: '5.00', currency: 'USD' }).error?.issues).toMatchObject([
      { path: ['currency'], code: 'invalid_value' },
    ]);
  });
});

function moneyOfCents(cents: bigint): Money {
  const digits = (cents < 0n ? -cents : cents).toString().padStart(3, '0');
  return Money.of(`${cents < 0n ? '-' : ''}${digits.slice(0, -2)}.${digits.slice(-2)}`, 'EUR');
}
