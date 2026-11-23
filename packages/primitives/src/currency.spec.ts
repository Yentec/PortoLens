import { describe, expect, it } from 'vitest';

import { CURRENCIES, currencyScale, isCurrency } from './currency.js';

describe('Currency', () => {
  it('supports EUR only in the prototype', () => {
    expect(CURRENCIES).toEqual(['EUR']);
  });

  it('accepts a supported currency code', () => {
    expect(isCurrency('EUR')).toBe(true);
  });

  it.each([
    ['an unsupported code', 'USD'],
    ['a lower-case code', 'eur'],
    ['an empty string', ''],
    ['a padded code', ' EUR'],
    ['a non-string value', 978],
    ['null', null],
    ['undefined', undefined],
  ])('rejects %s', (_label, value) => {
    expect(isCurrency(value)).toBe(false);
  });

  it('uses a scale of 2 decimal places for EUR', () => {
    expect(currencyScale('EUR')).toBe(2);
  });
});
