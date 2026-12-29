import { describe, expect, it } from 'vitest';

import {
  accountResponseSchema,
  accountsResponseSchema,
  createAccountRequestSchema,
  renameAccountRequestSchema,
} from './account.js';

const REQUEST = {
  name: 'Checking',
  kind: 'CHECKING',
  opening: { date: '2026-12-01', balance: '1250.40' },
};

const ACCOUNT = {
  id: '0193c4f2-7a1e-7c3d-9f00-2b8e5a6d4c10',
  name: 'Checking',
  kind: 'CHECKING',
  opening: { date: '2026-12-01', balance: { amount: '1250.40', currency: 'EUR' } },
  balance: { amount: '980.15', currency: 'EUR' },
  archivedAt: null,
  version: 1,
};

describe('createAccountRequestSchema (ADR 0041)', () => {
  it.each(['CHECKING', 'SAVINGS', 'INVESTMENT'])('accepts an account of kind %s', (kind) => {
    expect(createAccountRequestSchema.parse({ ...REQUEST, kind })).toEqual({ ...REQUEST, kind });
  });

  it.each(['0', '-250.75'])('accepts an opening balance of %s', (balance) => {
    const request = { ...REQUEST, opening: { ...REQUEST.opening, balance } };

    expect(createAccountRequestSchema.parse(request)).toEqual(request);
  });

  it.each([
    ['no opening', { opening: undefined }, ['opening'], 'invalid_type'],
    [
      'an opening without its balance',
      { opening: { date: '2026-12-01' } },
      ['opening', 'balance'],
      'invalid_type',
    ],
    [
      'three decimals',
      { opening: { date: '2026-12-01', balance: '12.345' } },
      ['opening', 'balance'],
      'invalid_format',
    ],
    [
      'a half-typed year',
      { opening: { date: '0202-12-01', balance: '0' } },
      ['opening', 'date'],
      'custom',
    ],
    ['an unknown kind', { kind: 'CREDIT_CARD' }, ['kind'], 'invalid_value'],
    ['a currency, which nobody chooses yet', { currency: 'EUR' }, [], 'unrecognized_keys'],
  ])('refuses %s', (_label, change, path, code) => {
    const { error } = createAccountRequestSchema.safeParse({ ...REQUEST, ...change });

    expect(error?.issues).toMatchObject([{ path, code }]);
  });
});

describe('renameAccountRequestSchema (ADR 0041)', () => {
  it('accepts a name', () => {
    expect(renameAccountRequestSchema.parse({ name: ' Joint ' })).toEqual({ name: 'Joint' });
  });

  it.each([{ kind: 'SAVINGS' }, { currency: 'EUR' }])('A1: refuses %o beside it', (change) => {
    const { error } = renameAccountRequestSchema.safeParse({ name: 'Joint', ...change });

    expect(error?.issues).toMatchObject([{ path: [], code: 'unrecognized_keys' }]);
  });
});

describe('accountResponseSchema (ADR 0041)', () => {
  it('accepts an account', () => {
    expect(accountResponseSchema.parse(ACCOUNT)).toEqual(ACCOUNT);
    expect(accountsResponseSchema.parse({ items: [ACCOUNT] })).toEqual({ items: [ACCOUNT] });
  });

  it.each([
    ['a balance that Money did not write', { balance: { amount: '980.1500', currency: 'EUR' } }],
    ['a balance without its currency', { balance: '980.15' }],
    ['no version', { version: undefined }],
  ])('refuses %s', (_label, change) => {
    expect(accountResponseSchema.safeParse({ ...ACCOUNT, ...change }).success).toBe(false);
  });
});
