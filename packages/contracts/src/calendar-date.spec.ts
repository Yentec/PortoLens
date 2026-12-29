import { describe, expect, it } from 'vitest';

import { calendarDateSchema } from './calendar-date.js';

describe('calendarDateSchema (ADR 0039)', () => {
  it.each(['2026-12-29', '2024-02-29', '1900-01-01', '9999-12-31'])(
    'accepts %s, as it is',
    (date) => {
      expect(calendarDateSchema.parse(date)).toBe(date);
    },
  );

  it.each([
    ['a day that does not exist', '2026-02-29'],
    ['a month that does not exist', '2026-13-01'],
    ['the year 0, which CalendarDate and PostgreSQL do not have', '0000-01-01'],
    ['a day before 1900', '1899-12-31'],
    ['a year that is not typed to its end', '0202-12-29'],
    ['one digit for the month', '2026-1-01'],
    ['an instant', '2026-12-29T00:00:00Z'],
    ['a French date', '29/12/2026'],
    ['a line break', '2026-12-29\n'],
    ['nothing', ''],
  ])('refuses %s', (_label, date) => {
    expect(calendarDateSchema.safeParse(date).error?.issues).toMatchObject([
      { path: [], code: 'custom' },
    ]);
  });

  it('refuses a number', () => {
    expect(calendarDateSchema.safeParse(20_261_229).error?.issues).toMatchObject([
      { code: 'invalid_type' },
    ]);
  });
});
