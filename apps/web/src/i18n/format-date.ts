import type { Language } from '@portolens/contracts';
import { CalendarDate } from '@portolens/primitives';

/** A business date (`YYYY-MM-DD`) in words. In UTC from end to end: a local `Date` could change the day. */
export function formatDate(date: string, language: Language): string {
  return new Intl.DateTimeFormat(language, { dateStyle: 'long', timeZone: 'UTC' }).format(
    CalendarDate.parse(date).toUtcDate(),
  );
}
