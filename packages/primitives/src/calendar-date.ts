import { PrimitiveError } from './primitive-error.js';
import { isTimeZone } from './time-zone.js';

/** Strict ISO calendar date: four-digit year, two-digit month and day, nothing else. */
const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

const MIN_YEAR = 1;
const MAX_YEAR = 9999;
const MS_PER_DAY = 86_400_000;

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function daysInMonth(year: number, month: number): number {
  if (month === 2) {
    return isLeapYear(year) ? 29 : 28;
  }
  return month === 4 || month === 6 || month === 9 || month === 11 ? 30 : 31;
}

function format(year: number, month: number, day: number): string {
  const pad = (value: number, length: number): string => String(value).padStart(length, '0');
  return `${pad(year, 4)}-${pad(month, 2)}-${pad(day, 2)}`;
}

function invalid(message: string): PrimitiveError {
  return new PrimitiveError('CALENDAR_DATE_INVALID', message);
}

/**
 * A business date (entry, tracking start, checkpoint): a day in the proleptic Gregorian
 * calendar, with no time and no time zone (ADR 0005). Years 0001 to 9999. Immutable.
 *
 * Stored as its `YYYY-MM-DD` string: with four-digit years, string order is chronological order.
 * Never convert it through a local `Date`: use `toUtcDate` / `fromUtcDate` at the database
 * boundary only.
 */
export class CalendarDate {
  readonly #iso: string;

  private constructor(iso: string) {
    this.#iso = iso;
  }

  /**
   * Parses a `YYYY-MM-DD` string (API payload, query parameter) and checks that the day exists.
   *
   * @throws PrimitiveError CALENDAR_DATE_INVALID
   */
  static parse(value: string): CalendarDate {
    const match = typeof value === 'string' ? ISO_DATE_PATTERN.exec(value) : null;
    if (!match) {
      throw invalid('Date is not in YYYY-MM-DD format.');
    }
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    if (year < MIN_YEAR || month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) {
      throw invalid('Date does not exist in the calendar.');
    }
    return new CalendarDate(value);
  }

  /**
   * Reads a database `DATE` as returned by Prisma: a `Date` at exactly midnight UTC.
   * Only UTC getters are used, so the server's time zone never shifts the day (ADR 0005).
   * A `Date` with a time of day is rejected: it is an instant, not a calendar date.
   *
   * @throws PrimitiveError CALENDAR_DATE_INVALID
   */
  static fromUtcDate(date: Date): CalendarDate {
    const time = date instanceof Date ? date.getTime() : Number.NaN;
    if (Number.isNaN(time)) {
      throw invalid('Value is not a valid Date.');
    }
    if (time % MS_PER_DAY !== 0) {
      throw invalid('Date is not at midnight UTC.');
    }
    const year = date.getUTCFullYear();
    if (year < MIN_YEAR || year > MAX_YEAR) {
      throw invalid('Date is outside years 0001 to 9999.');
    }
    return new CalendarDate(format(year, date.getUTCMonth() + 1, date.getUTCDate()));
  }

  /**
   * The calendar date shown by a wall clock in `timeZone` at `instant`. "Today" for a
   * workspace is `fromInstant(clock.now(), workspace.timezone)` (ADR 0005): never the UTC day,
   * which is still yesterday in Paris between midnight and 1 or 2 a.m.
   *
   * Pure: the instant is a parameter, so the caller's Clock decides what "now" is.
   * Daylight saving time needs no special case: `Intl` applies the offset in force at `instant`.
   *
   * @throws PrimitiveError TIME_ZONE_INVALID, CALENDAR_DATE_INVALID
   */
  static fromInstant(instant: Date, timeZone: string): CalendarDate {
    if (!isTimeZone(timeZone)) {
      throw new PrimitiveError('TIME_ZONE_INVALID', 'Unknown or unsupported time zone.');
    }
    if (!(instant instanceof Date) || Number.isNaN(instant.getTime())) {
      throw invalid('Instant is not a valid Date.');
    }
    // Parts are read by type, with the Gregorian calendar and Latin digits forced, so the result
    // never depends on the locale or the default calendar of the machine.
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      calendar: 'gregory',
      numberingSystem: 'latn',
      era: 'short',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
    }).formatToParts(instant);
    const part = (type: Intl.DateTimeFormatPartTypes): string =>
      parts.find((candidate) => candidate.type === type)?.value ?? '';

    const year = Number(part('year'));
    if (part('era') !== 'AD' || year < MIN_YEAR || year > MAX_YEAR) {
      throw invalid('Instant is outside years 0001 to 9999.');
    }
    return new CalendarDate(format(year, Number(part('month')), Number(part('day'))));
  }

  get year(): number {
    return Number(this.#iso.slice(0, 4));
  }

  /** 1 (January) to 12 (December). */
  get month(): number {
    return Number(this.#iso.slice(5, 7));
  }

  get day(): number {
    return Number(this.#iso.slice(8, 10));
  }

  /** The same day as a `Date` at midnight UTC, for the database boundary (Prisma `DATE`). */
  toUtcDate(): Date {
    const date = new Date(0);
    // setUTCFullYear, not Date.UTC: Date.UTC maps years 0 to 99 to 1900 to 1999.
    date.setUTCFullYear(this.year, this.month - 1, this.day);
    return date;
  }

  /** -1 when this date is earlier than `other`, 0 when the same day, 1 when later. */
  compare(other: CalendarDate): -1 | 0 | 1 {
    return this.#iso < other.#iso ? -1 : this.#iso > other.#iso ? 1 : 0;
  }

  equals(other: CalendarDate): boolean {
    return this.#iso === other.#iso;
  }

  isBefore(other: CalendarDate): boolean {
    return this.#iso < other.#iso;
  }

  isAfter(other: CalendarDate): boolean {
    return this.#iso > other.#iso;
  }

  /** `YYYY-MM-DD`, the format used at every boundary (API, database, frontend). */
  toString(): string {
    return this.#iso;
  }

  toJSON(): string {
    return this.#iso;
  }
}
