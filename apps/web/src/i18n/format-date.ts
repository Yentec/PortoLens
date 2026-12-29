import type { Language } from '@portolens/contracts';
import { CalendarDate } from '@portolens/primitives';

/**
 * A business date (`YYYY-MM-DD`) in words, or some of its `parts`. In UTC from end to end: a local `Date` could
 * change the day.
 */
export function formatDate(
  date: string,
  language: Language,
  parts: Intl.DateTimeFormatOptions = { dateStyle: 'long' },
): string {
  return new Intl.DateTimeFormat(language, { ...parts, timeZone: 'UTC' }).format(
    CalendarDate.parse(date).toUtcDate(),
  );
}
