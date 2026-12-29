import { describe, expect, it } from 'vitest';

import { addDays, addMonths, dayOfWeek, weeksOfMonth } from './calendar-days';

describe('days of the calendar (ADR 0044)', () => {
  it.each([
    ['2026-12-29', 1, '2026-12-30'],
    ['2026-12-31', 1, '2027-01-01'],
    ['2024-03-01', -1, '2024-02-29'],
    // The clocks change in Europe on that night.
    ['2026-03-28', 2, '2026-03-30'],
  ])('%s and %i days is %s', (day, count, expected) => {
    expect(addDays(day, count)).toBe(expected);
  });

  it.each([
    ['2026-12-15', -1, '2026-11-15'],
    ['2026-12-15', 1, '2027-01-15'],
    ['2026-01-15', -1, '2025-12-15'],
    ['2026-03-31', -1, '2026-02-28'],
    ['2024-02-29', -12, '2023-02-28'],
    ['2024-02-29', 12, '2025-02-28'],
  ])('%s and %i months is %s', (day, count, expected) => {
    expect(addMonths(day, count)).toBe(expected);
  });

  it('starts the weeks on Monday', () => {
    expect(dayOfWeek('2026-12-28')).toBe(0);
    expect(dayOfWeek('2027-01-03')).toBe(6);
  });

  it('gives the weeks of a month, and nothing of the others', () => {
    const weeks = weeksOfMonth('2026-12-15');

    expect(weeks).toHaveLength(5);
    expect(weeks[0]).toEqual([
      undefined,
      '2026-12-01',
      '2026-12-02',
      '2026-12-03',
      '2026-12-04',
      '2026-12-05',
      '2026-12-06',
    ]);
    expect(weeks[4]).toEqual([
      '2026-12-28',
      '2026-12-29',
      '2026-12-30',
      '2026-12-31',
      undefined,
      undefined,
      undefined,
    ]);
    // From the shortest month to the one that touches the most weeks.
    expect(weeksOfMonth('2027-02-10')).toHaveLength(4);
    expect(weeksOfMonth('2026-08-10')).toHaveLength(6);
  });
});
