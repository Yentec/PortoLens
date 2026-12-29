import { CalendarDate } from '@portolens/primitives';

/** Computations of the calendar, on `YYYY-MM-DD` days: in UTC, a local `Date` could change the day (ADR 0005). */

const MS_PER_DAY = 86_400_000;

export function addDays(day: string, count: number): string {
  const time = CalendarDate.parse(day).toUtcDate().getTime() + count * MS_PER_DAY;
  return CalendarDate.fromUtcDate(new Date(time)).toString();
}

/** The same day of another month, or its last one when it is shorter: a month before March 31 is February 28. */
export function addMonths(day: string, count: number): string {
  const { year, month, day: dayOfMonth } = CalendarDate.parse(day);
  // The day 0 of a month is the last one of the month before.
  const lastDay = new Date(Date.UTC(year, month + count, 0));
  lastDay.setUTCDate(Math.min(dayOfMonth, lastDay.getUTCDate()));
  return CalendarDate.fromUtcDate(lastDay).toString();
}

/** 0 for Monday, 6 for Sunday. */
export function dayOfWeek(day: string): number {
  return (CalendarDate.parse(day).toUtcDate().getUTCDay() + 6) % 7;
}

/** The weeks of the month of `day`, from Monday to Sunday: `undefined` for the days of another month. */
export function weeksOfMonth(day: string): (string | undefined)[][] {
  const month = day.slice(0, 7);
  const monday = addDays(`${month}-01`, -dayOfWeek(`${month}-01`));
  const weeks: (string | undefined)[][] = [];
  for (let start = monday; start.slice(0, 7) <= month; start = addDays(start, 7)) {
    weeks.push(
      Array.from({ length: 7 }, (_, index) => addDays(start, index)).map((date) =>
        date.startsWith(month) ? date : undefined,
      ),
    );
  }
  return weeks;
}
