import { describe, expect, it } from 'vitest';

import {
  categoriesResponseSchema,
  categoryResponseSchema,
  createCategoryRequestSchema,
} from './category.js';

const REQUEST = { name: 'Groceries', kind: 'EXPENSE' };

const CATEGORY = {
  id: '0193c4f2-7a1e-7c3d-9f00-2b8e5a6d4c10',
  name: 'Groceries',
  kind: 'EXPENSE',
  archivedAt: null,
  version: 1,
};

describe('createCategoryRequestSchema (ADR 0040)', () => {
  it.each(['INCOME', 'EXPENSE'])('accepts a category of kind %s', (kind) => {
    expect(createCategoryRequestSchema.parse({ ...REQUEST, kind })).toEqual({ ...REQUEST, kind });
  });

  it.each([
    ['a name made of spaces', { name: '  ' }, ['name'], 'too_small'],
    ['no name', { name: undefined }, ['name'], 'invalid_type'],
    ['an unknown kind', { kind: 'TRANSFER' }, ['kind'], 'invalid_value'],
    ['a version, which the API decides', { version: 3 }, [], 'unrecognized_keys'],
  ])('refuses %s', (_label, change, path, code) => {
    const { error } = createCategoryRequestSchema.safeParse({ ...REQUEST, ...change });

    expect(error?.issues).toMatchObject([{ path, code }]);
  });
});

describe('categoryResponseSchema (ADR 0040)', () => {
  it.each([null, '2026-12-29T10:15:00.000Z'])('accepts a category archived at %s', (archivedAt) => {
    expect(categoryResponseSchema.parse({ ...CATEGORY, archivedAt })).toEqual({
      ...CATEGORY,
      archivedAt,
    });
  });

  it.each([
    ['a missing archivedAt: a nullable property is always there', { archivedAt: undefined }],
    ['an instant that is not UTC', { archivedAt: '2026-12-29T10:15:00+01:00' }],
    ['no version', { version: undefined }],
  ])('refuses %s', (_label, change) => {
    expect(categoryResponseSchema.safeParse({ ...CATEGORY, ...change }).success).toBe(false);
  });
});

describe('categoriesResponseSchema (ADR 0040)', () => {
  it('accepts a list, in an object that can grow', () => {
    expect(categoriesResponseSchema.parse({ items: [CATEGORY] })).toEqual({ items: [CATEGORY] });
    expect(categoriesResponseSchema.safeParse([CATEGORY]).success).toBe(false);
  });
});
