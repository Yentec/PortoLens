import { CalendarDate } from '@portolens/primitives';
import { z } from 'zod';

const EARLIEST = CalendarDate.parse('1900-01-01');

/**
 * A business date, `YYYY-MM-DD`, in a request or an answer (ADR 0005, 0039): a day that exists, from 1900
 * on. Before that, it is a year that was not typed to its end: `0202-12-29` (ADR 0041).
 *
 * Whether it may be in the future is a business rule: it depends on the time zone of the workspace.
 */
export const calendarDateSchema = z.string().refine(isCalendarDate);

function isCalendarDate(value: string): boolean {
  try {
    return !CalendarDate.parse(value).isBefore(EARLIEST);
  } catch {
    return false;
  }
}
