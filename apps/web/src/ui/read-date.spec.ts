import { describe, expect, it } from 'vitest';

import { formatDate } from '../i18n/format-date';
import { readDate } from './read-date';

const TODAY = '2026-12-30';

describe('readDate (ADR 0047)', () => {
  it.each([
    ['28/12/2026', '2026-12-28'],
    ['28/12/26', '2026-12-28'],
    ['28/12', '2026-12-28'],
    ['28122026', '2026-12-28'],
    ['281226', '2026-12-28'],
    ['2812', '2026-12-28'],
    ['28.12.2026', '2026-12-28'],
    ['28-12', '2026-12-28'],
    ['28 12 26', '2026-12-28'],
    [' 5/3 ', '2026-03-05'],
    ['2026-12-28', '2026-12-28'],
    ['30/12', TODAY],
    ['29/02/2024', '2024-02-29'],
    ['01/01/1900', '1900-01-01'],
  ])('reads %s in French', (text, date) => {
    expect(readDate(text, 'fr', TODAY)).toBe(date);
  });

  it.each([
    ['12/28/2026', '2026-12-28'],
    ['12/28', '2026-12-28'],
    ['1228', '2026-12-28'],
    ['3/5', '2026-03-05'],
    ['2026-12-28', '2026-12-28'],
  ])('reads %s in English, with the month first', (text, date) => {
    expect(readDate(text, 'en', TODAY)).toBe(date);
  });

  it.each([
    ['the month first in French', '12/28', 'fr'],
    ['the day first in English', '28/12', 'en'],
    ['a day that does not exist', '31/11/2026', 'fr'],
    ['February 29 of a year without it', '29/02', 'fr'],
    ['a month that does not exist', '01/13/2026', 'fr'],
    ['a day that has not come', '31/12/2026', 'fr'],
    ['an ISO day that has not come', '2026-12-31', 'fr'],
    ['a year before 1900', '31/12/1899', 'fr'],
    ['a year of two digits that has not come', '01/01/99', 'fr'],
    ['three digits', '312', 'fr'],
    ['five digits', '28122', 'fr'],
    ['a year of three digits', '28/12/202', 'fr'],
    ['two separators that differ', '28/12-2026', 'fr'],
    ['a separator at the end', '28/', 'fr'],
    ['a month in words', '28 décembre', 'fr'],
    ['nothing', ' ', 'fr'],
  ] as const)('does not guess: %s', (_label, text, language) => {
    expect(readDate(text, language, TODAY)).toBeUndefined();
  });

  it.each([
    ['last month, in January', '28/12', '2027-01-05', '2026-12-28'],
    ['this year when it has come', '05/01', '2027-01-05', '2027-01-05'],
    ['less than six months back', '06/07', '2027-01-05', '2026-07-06'],
    ['not six months back', '05/07', '2027-01-05', undefined],
    ['not tomorrow, a year back', '31/12', TODAY, undefined],
  ])('chooses the year that is missing: %s', (_label, text, today, date) => {
    expect(readDate(text, 'fr', today)).toBe(date);
  });

  it.each([
    ['28', TODAY, '2026-12-28'],
    ['5', TODAY, '2026-12-05'],
    ['30', TODAY, TODAY],
    ['31', TODAY, undefined],
    ['0', TODAY, undefined],
    // Neither the end of last month, nor another day of a shorter one.
    ['28', '2027-01-05', undefined],
    ['31', '2026-11-30', undefined],
  ])('reads the day %s alone in this month only (today is %s)', (text, today, date) => {
    expect(readDate(text, 'fr', today)).toBe(date);
    expect(readDate(text, 'en', today)).toBe(date);
  });

  it.each(['en', 'fr'] as const)('reads what the field writes in %s', (language) => {
    const parts = { day: '2-digit', month: '2-digit', year: 'numeric' } as const;
    for (const date of ['1900-01-01', '2024-02-29', '2026-03-05', TODAY]) {
      expect(readDate(formatDate(date, language, parts), language, TODAY)).toBe(date);
    }
  });
});
