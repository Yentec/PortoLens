import { describe, expect, it } from 'vitest';

import { countFilters, readFilters } from './operation-filters';

const ID = '01a28e7a-fabf-772f-92bb-ad9e43230301';

describe('readFilters (ADR 0048)', () => {
  it('reads what the application writes in the address', () => {
    const filters = {
      accountId: ID,
      categoryId: ID,
      from: '2026-12-01',
      to: '2026-12-01',
      voided: true,
    } as const;

    expect(readFilters({ ...filters })).toEqual(filters);
    expect(readFilters({})).toEqual({});
  });

  it.each([
    ['an identifier', { accountId: '../me' }],
    ['a number', { categoryId: 12 }],
    ['a day', { from: '2026-02-30' }],
    ['a year', { to: '0026-12-01' }],
    ['a switch', { voided: 'yes' }],
    ['a switch that hides nothing', { voided: false }],
    ['the searched text, which is never there', { search: 'pharmacy' }],
  ])('leaves out %s that the API would refuse, and keeps the others', (_label, wrong) => {
    expect(readFilters({ accountId: ID, from: '2026-12-01', ...wrong })).toEqual({
      ...('accountId' in wrong ? {} : { accountId: ID }),
      ...('from' in wrong ? {} : { from: '2026-12-01' }),
    });
  });

  it('leaves out the end of a period that ends before it begins', () => {
    expect(readFilters({ from: '2026-12-02', to: '2026-12-01' })).toEqual({ from: '2026-12-02' });
  });
});

describe('countFilters (ADR 0048)', () => {
  it.each([
    [0, {}],
    [1, { from: '2026-12-01', to: '2026-12-31' }],
    [1, { to: '2026-12-31' }],
    [4, { accountId: ID, categoryId: ID, from: '2026-12-01', voided: true as const }],
  ])('counts %i: the two days are one period', (count, filters) => {
    expect(countFilters(filters)).toBe(count);
  });
});
