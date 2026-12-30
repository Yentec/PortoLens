import { describe, expect, it } from 'vitest';

import { daysOf, periodOf } from './periods';

describe('periods (ADR 0048)', () => {
  it.each([
    ['thisMonth', '2026-12-30', '2026-12-01', '2026-12-31'],
    ['thisMonth', '2028-02-10', '2028-02-01', '2028-02-29'],
    ['lastMonth', '2026-12-31', '2026-11-01', '2026-11-30'],
    ['lastMonth', '2027-01-05', '2026-12-01', '2026-12-31'],
    ['thisYear', '2027-01-05', '2027-01-01', '2027-12-31'],
  ] as const)('gives the days of %s on %s, then its name back', (period, today, from, to) => {
    expect(daysOf(period, today)).toEqual({ from, to });
    expect(periodOf({ from, to }, today)).toBe(period);
  });

  it.each([
    ['no day', {}, 'all'],
    ['a beginning only', { from: '2026-12-01' }, 'custom'],
    ['an end only', { to: '2026-12-31' }, 'custom'],
    ['a month to this day', { from: '2026-12-01', to: '2026-12-30' }, 'custom'],
  ])('names %s', (_label, days, period) => {
    expect(periodOf(days, '2026-12-30')).toBe(period);
  });
});
