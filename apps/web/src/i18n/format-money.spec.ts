import { describe, expect, it } from 'vitest';

import { formatAmount, formatMoney, formatMovement } from './format-money';

describe('formatMoney (ADR 0043)', () => {
  it.each([
    ['en', '1234.50', '€1,234.50'],
    ['en', '-93.84', '-€93.84'],
    // Spaces that do not break the line: narrow between thousands, wider before the currency.
    ['fr', '1234.50', '1\u202f234,50\u00a0€'],
    ['fr', '-93.84', '-93,84\u00a0€'],
  ] as const)('writes amounts in %s: %s', (language, amount, text) => {
    expect(formatMoney({ amount, currency: 'EUR' }, language)).toBe(text);
  });

  it('is exact beyond what a number can hold', () => {
    const money = { amount: '9007199254740993.01', currency: 'EUR' } as const;

    expect(formatMoney(money, 'en')).toBe('€9,007,199,254,740,993.01');
  });
});

describe('formatMovement (ADR 0048)', () => {
  it.each([
    ['en', '1234.50', '+€1,234.50'],
    ['en', '-93.84', '-€93.84'],
    ['fr', '1234.50', '+1\u202f234,50\u00a0€'],
    ['fr', '-93.84', '-93,84\u00a0€'],
  ] as const)('writes the sign of both directions in %s: %s', (language, amount, text) => {
    expect(formatMovement({ amount, currency: 'EUR' }, language)).toBe(text);
  });
});

describe('formatAmount (ADR 0043)', () => {
  it.each([
    ['en', '1234.50', '1234.50'],
    ['fr', '1234.50', '1234,50'],
    ['fr', '-0.05', '-0,05'],
  ] as const)('writes amounts to correct in %s: %s', (language, amount, text) => {
    expect(formatAmount({ amount, currency: 'EUR' }, language)).toBe(text);
  });
});
