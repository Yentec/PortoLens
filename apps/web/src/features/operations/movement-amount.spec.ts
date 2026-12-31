import { describe, expect, it } from 'vitest';

import { lineAmount, separateSign, signedAmount } from './movement-amount';

describe('separateSign (ADR 0048)', () => {
  it.each([
    ['45,90', { digits: '45,90' }],
    ['', { digits: '' }],
    ['-45,90', { digits: '45,90', direction: 'EXPENSE' }],
    ['+', { digits: '', direction: 'INCOME' }],
    // As a bank or this application writes it.
    [' \u2212 45,90 €', { digits: ' 45,90 €', direction: 'EXPENSE' }],
    ['+2\u202f350,00\u00a0€', { digits: '2\u202f350,00\u00a0€', direction: 'INCOME' }],
    ['5-3', { digits: '5-3' }],
  ])('reads "%s"', (typed, expected) => {
    expect(separateSign(typed)).toEqual(expected);
  });
});

describe('lineAmount (ADR 0048)', () => {
  it.each([
    ['45,90', 'EXPENSE', '-45.90'],
    ['45,90', 'INCOME', '45.90'],
    // A discount on a purchase, and a fee on an income.
    ['-5', 'EXPENSE', '5'],
    ['-5', 'INCOME', '-5'],
    ['+5', 'EXPENSE', '-5'],
    ['1,234', 'EXPENSE', undefined],
    ['', 'INCOME', undefined],
  ] as const)('gives "%s" the sign of its line (%s)', (typed, direction, amount) => {
    expect(lineAmount(typed, direction)).toBe(amount);
  });
});

describe('signedAmount (ADR 0048)', () => {
  it.each([
    ['45,90', 'EXPENSE', '-45.90'],
    ['45,90', 'INCOME', '45.90'],
    ['', 'EXPENSE', undefined],
    ['1,234', 'INCOME', undefined],
    ['-45,90', 'EXPENSE', undefined],
    ['-45,90', 'INCOME', undefined],
  ] as const)('gives "%s" its sign (%s)', (digits, direction, amount) => {
    expect(signedAmount(digits, direction)).toBe(amount);
  });
});
