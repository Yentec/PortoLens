import { describe, expect, it } from 'vitest';

import {
  operationResponseSchema,
  operationsQuerySchema,
  operationsResponseSchema,
} from './operation.js';

const ID = '0193c4f2-7a1e-7c3d-9f00-2b8e5a6d4c10';

const OPENING = {
  id: ID,
  type: 'OPENING',
  accountId: ID,
  date: '2026-09-01',
  amount: { amount: '0.00', currency: 'EUR' },
};

const TRANSACTION = {
  ...OPENING,
  type: 'TRANSACTION',
  amount: { amount: '-45.90', currency: 'EUR' },
  label: 'Market',
  note: null,
  isFixed: false,
  lines: [{ id: ID, categoryId: ID, amount: { amount: '-45.90', currency: 'EUR' }, note: null }],
  voidedAt: null,
  version: 1,
};

describe('operationResponseSchema (ADR 0045)', () => {
  it.each([OPENING, TRANSACTION])('accepts an operation of type $type', (operation) => {
    expect(operationResponseSchema.parse(operation)).toEqual(operation);
  });

  it('refuses the shape of another type, and a type that is not known yet', () => {
    expect(operationResponseSchema.safeParse({ ...OPENING, type: 'TRANSACTION' }).success).toBe(
      false,
    );
    expect(operationResponseSchema.safeParse({ ...OPENING, type: 'TRANSFER' }).success).toBe(false);
  });
});

describe('operationsQuerySchema (ADR 0046)', () => {
  it('gives a first page of 50, without the voided operations, when nothing is asked for', () => {
    expect(operationsQuerySchema.parse({})).toEqual({ voided: false, limit: 50 });
  });

  it('reads every filter from its text', () => {
    const query = {
      accountId: ID,
      categoryId: ID,
      from: '2026-10-01',
      to: '2026-10-31',
      search: 'market',
    };

    expect(
      operationsQuerySchema.parse({ ...query, voided: 'true', limit: '100', cursor: 'abc' }),
    ).toEqual({ ...query, voided: true, limit: 100, cursor: 'abc' });
    expect(operationsQuerySchema.parse({ voided: 'false', limit: '1' })).toEqual({
      voided: false,
      limit: 1,
    });
  });

  it('accepts a period of one day, and one without a beginning or an end', () => {
    const day = '2026-10-01';

    for (const period of [{ from: day, to: day }, { from: day }, { to: day }]) {
      expect(operationsQuerySchema.parse(period)).toMatchObject(period);
    }
  });

  it('refuses a period that ends before it begins, at its end', () => {
    const { error } = operationsQuerySchema.safeParse({ from: '2026-10-02', to: '2026-10-01' });

    expect(error?.issues.map(({ path }) => path)).toEqual([['to']]);
  });

  it.each([
    { accountId: 'checking' },
    { categoryId: '' },
    { from: '2026-02-30' },
    { voided: 'yes' },
    { limit: '0' },
    { limit: '101' },
    { limit: '1.5' },
    { limit: '' },
    { search: 'a'.repeat(101) },
    { cursor: 'a'.repeat(201) },
    { type: 'OPENING' },
    { accountId: [ID, ID] },
  ])('refuses %o', (query) => {
    expect(operationsQuerySchema.safeParse(query).success).toBe(false);
  });
});

describe('operationsResponseSchema (ADR 0046)', () => {
  it('accepts a page of operations of every type, and the last one', () => {
    const page = {
      items: [
        { ...TRANSACTION, balanceAfter: null },
        { ...OPENING, balanceAfter: { amount: '0.00', currency: 'EUR' } },
      ],
      nextCursor: 'abc',
    };

    expect(operationsResponseSchema.parse(page)).toEqual(page);
    expect(operationsResponseSchema.parse({ items: [], nextCursor: null }).nextCursor).toBeNull();
  });

  it.each([TRANSACTION, OPENING])('refuses a $type that does not tell its balance', (operation) => {
    const page = { items: [operation], nextCursor: null };

    expect(operationsResponseSchema.safeParse(page).success).toBe(false);
  });
});
