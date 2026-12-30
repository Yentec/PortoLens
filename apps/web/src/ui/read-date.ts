import { calendarDateSchema, type Language } from '@portolens/contracts';

import { addMonths } from './calendar-days';

const DAY_ALONE = /^\d{1,2}$/;
const PATTERNS = [
  // Digits alone: the numeric keyboard of an iPhone has no separator.
  /^(?<first>\d{2})(?<second>\d{2})(?<year>\d{2}|\d{4})?$/,
  // The same separator twice.
  /^(?<first>\d{1,2})(?<separator>[/.\- ])(?<second>\d{1,2})(?:\k<separator>(?<year>\d{2}|\d{4}))?$/,
];

/** How far back a day without its year can be, when it has not come this year. */
const MONTHS_BACK = 6;

/**
 * The day that someone typed, up to `today`, as the API expects it (ADR 0047): `28/12`, `2812` and `28/12/2026` in
 * French, `12/28` in English. A day alone is one of this month.
 *
 * `undefined` when it cannot be read for sure, or has not come: `12/28` in French is not turned round.
 */
export function readDate(text: string, language: Language, today: string): string | undefined {
  const typed = text.trim();
  if (isPastDay(typed, today)) {
    return typed;
  }
  if (DAY_ALONE.test(typed)) {
    return pastDay(today.slice(0, 7), typed, today);
  }
  const match = PATTERNS.map((pattern) => pattern.exec(typed)).find((found) => found !== null);
  const { first = '', second = '', year } = match?.groups ?? {};
  const [month, day] = language === 'en' ? [first, second] : [second, first];
  const inYear = (chosen: number | string) =>
    pastDay(`${chosen}-${month.padStart(2, '0')}`, day, today);
  if (year !== undefined) {
    return inYear(year.length === 2 ? `20${year}` : year);
  }

  const thisYear = Number(today.slice(0, 4));
  // In January, `28/12` is last month. In December, tomorrow is a mistake, and not a day of last year.
  const lastYear = inYear(thisYear - 1);
  const isRecent = lastYear !== undefined && lastYear > addMonths(today, -MONTHS_BACK);
  return inYear(thisYear) ?? (isRecent ? lastYear : undefined);
}

/** The day of a month (`YYYY-MM`), when it exists and has come. */
function pastDay(month: string, day: string, today: string): string | undefined {
  const date = `${month}-${day.padStart(2, '0')}`;
  return isPastDay(date, today) ? date : undefined;
}

function isPastDay(date: string, today: string): boolean {
  return calendarDateSchema.safeParse(date).success && date <= today;
}
