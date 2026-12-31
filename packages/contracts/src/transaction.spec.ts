import { describe, expect, it } from 'vitest';

import {
  changeTransactionRequestSchema,
  transactionRequestSchema,
  transactionResponseSchema,
} from './transaction.js';

const ID = '0193c4f2-7a1e-7c3d-9f00-2b8e5a6d4c10';

const LINE = { categoryId: ID, amount: '-45.90', note: null };

const REQUEST = {
  accountId: ID,
  date: '2026-12-28',
  amount: '-45.90',
  label: 'Market',
  note: null,
  isFixed: false,
  lines: [LINE],
};

const eur = (amount: string) => ({ amount, currency: 'EUR' });

const TRANSACTION = {
  ...REQUEST,
  id: ID,
  type: 'TRANSACTION',
  amount: eur('-45.90'),
  lines: [{ ...LINE, id: ID, amount: eur('-45.90') }],
  voidedAt: null,
  version: 1,
};

const linesOf = (count: number) => Array.from({ length: count }, () => LINE);

describe('transactionRequestSchema (ADR 0045)', () => {
  it.each([
    ['one line', {}],
    ['50 lines, whose sum is checked by the domain', { lines: linesOf(50) }],
    ['money that comes in', { amount: '1200', lines: [{ ...LINE, amount: '1200' }] }],
    ['a fixed charge, with a note', { isFixed: true, note: 'Until June' }],
  ])('accepts %s', (_label, change) => {
    const request = { ...REQUEST, ...change };

    expect(transactionRequestSchema.parse(request)).toEqual(request);
  });

  it.each([
    ['O2: no line', { lines: [] }, ['lines'], 'too_small'],
    ['51 lines', { lines: linesOf(51) }, ['lines'], 'too_big'],
    ['M1: an amount of zero', { amount: '0.00' }, ['amount'], 'custom'],
    [
      'M1: a line of zero, which it names',
      { lines: [LINE, { ...LINE, amount: '-0' }] },
      ['lines', 1, 'amount'],
      'custom',
    ],
    ['three decimals, once', { amount: '0.000' }, ['amount'], 'invalid_format'],
    ['a half-typed year', { date: '0202-12-28' }, ['date'], 'custom'],
    ['no label', { label: undefined }, ['label'], 'invalid_type'],
    ['no choice about the fixed charge', { isFixed: undefined }, ['isFixed'], 'invalid_type'],
    ['a malformed account', { accountId: 'checking' }, ['accountId'], 'invalid_format'],
    [
      'the identifier of a line, which the API gives',
      { lines: [{ ...LINE, id: ID }] },
      ['lines', 0],
      'unrecognized_keys',
    ],
    ['O1: a type', { type: 'TRANSFER' }, [], 'unrecognized_keys'],
  ])('%s: refused', (_label, change, path, code) => {
    const { error } = transactionRequestSchema.safeParse({ ...REQUEST, ...change });

    expect(error?.issues).toMatchObject([{ path, code }]);
  });
});

describe('changeTransactionRequestSchema (ADR 0045)', () => {
  const OTHER_ID = '0193c4f2-7a1e-7c3d-9f00-2b8e5a6d4c11';

  it('accepts lines that exist, and new ones, which may look the same', () => {
    const lines = [{ ...LINE, id: ID }, LINE, { ...LINE, id: OTHER_ID }, LINE];

    expect(changeTransactionRequestSchema.parse({ ...REQUEST, lines })).toEqual({
      ...REQUEST,
      lines,
    });
  });

  it.each([
    [
      'the same line twice, even in capitals',
      { lines: [{ ...LINE, id: ID }, LINE, { ...LINE, id: ID.toUpperCase() }] },
      ['lines', 2, 'id'],
      'custom',
    ],
    ['O2: no line', { lines: [] }, ['lines'], 'too_small'],
    ['51 lines', { lines: linesOf(51) }, ['lines'], 'too_big'],
    ['O7: the date of its voiding', { voidedAt: null }, [], 'unrecognized_keys'],
    [
      'a position, which is the one in the list',
      { lines: [{ ...LINE, position: 0 }] },
      ['lines', 0],
      'unrecognized_keys',
    ],
  ])('%s: refused', (_label, change, path, code) => {
    const { error } = changeTransactionRequestSchema.safeParse({ ...REQUEST, ...change });

    expect(error?.issues).toMatchObject([{ path, code }]);
  });
});

describe('transactionResponseSchema (ADR 0045)', () => {
  it.each([null, '2026-12-29T10:15:00.000Z'])('accepts a transaction voided at %s', (voidedAt) => {
    const transaction = { ...TRANSACTION, voidedAt };

    expect(transactionResponseSchema.parse(transaction)).toEqual(transaction);
  });

  it.each([
    ['O2: no line', { lines: [] }],
    ['a missing note: a nullable property is always there', { note: undefined }],
    ['an amount without its currency', { amount: '-45.90' }],
    ['no version', { version: undefined }],
  ])('%s: refused', (_label, change) => {
    expect(transactionResponseSchema.safeParse({ ...TRANSACTION, ...change }).success).toBe(false);
  });
});
