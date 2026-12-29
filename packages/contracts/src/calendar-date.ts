import { CalendarDate } from '@portolens/primitives';
import { z } from 'zod';

/**
 * A business date, `YYYY-MM-DD`, in a request or an answer (ADR 0005, 0039): a day that exists.
 * Whether it may be in the future is a business rule: it depends on the time zone of the workspace.
 */
export const calendarDateSchema = z.string().refine(isCalendarDate);

function isCalendarDate(value: string): boolean {
  try {
    CalendarDate.parse(value);
    return true;
  } catch {
    return false;
  }
}
