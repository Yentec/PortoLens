import { describe, expect, it } from 'vitest';

import { operationResponseSchema } from './operation.js';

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
