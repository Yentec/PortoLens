import { amountSchema } from '@portolens/contracts';
import { describe, expect, it } from 'vitest';

import { formatAmount, formatMoney } from '../i18n/format-money';
import { readAmount } from './read-amount';

describe('readAmount (ADR 0043)', () => {
  it.each([
    ['1234', '1234'],
    ['1234,56', '1234.56'],
    ['1234.56', '1234.56'],
    ['1 234,56 €', '1234.56'],
    ['1,234.56', '1234.56'],
    ['1.234,56', '1234.56'],
    ['1 234 567', '1234567'],
    ['1,234,567.8', '1234567.8'],
    ['-150,2', '-150.2'],
    ['- 150', '-150'],
    ['\u2212150', '-150'],
    [' €5 ', '5'],
    ['0', '0'],
  ])('reads %s', (text, amount) => {
    expect(readAmount(text)).toBe(amount);
    expect(amountSchema.safeParse(amount).success).toBe(true);
  });

  it.each([
    ['a comma that may be for the thousands', '1,234'],
    ['a point that may be for the thousands', '1.234'],
    ['three decimals', '12,345'],
    ['thousands that are not three digits', '1 23'],
    ['separators in the wrong order', '1.234.56'],
    ['the same separator twice', '1,234,56'],
    ['no digit after the separator', '12,'],
    ['no digit before it', ',50'],
    ['another currency', '$5'],
    ['a currency in the middle', '1€50'],
    ['two signs', '--5'],
    ['a calculation', '5+5'],
    ['an exponent', '1e3'],
    ['words', 'five'],
    ['nothing', ' '],
  ])('does not guess: %s', (_label, text) => {
    expect(readAmount(text)).toBeUndefined();
  });

  it.each(['en', 'fr'] as const)('reads what the application writes in %s', (language) => {
    for (const amount of ['0.00', '-93.84', '1234.50', '999999999999.99']) {
      const money = { amount, currency: 'EUR' } as const;

      expect(readAmount(formatMoney(money, language))).toBe(amount);
      expect(readAmount(formatAmount(money, language))).toBe(amount);
    }
  });
});
