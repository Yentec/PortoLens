import { describe, expect, it } from 'vitest';

import { CalendarDate } from './calendar-date.js';
import { expectRejected } from './testing/primitive-error-assertions.js';

const date = (value: string): CalendarDate => CalendarDate.parse(value);

describe('CalendarDate', () => {
  describe('parsing', () => {
    it('reads a YYYY-MM-DD string and exposes its parts', () => {
      const parsed = date('2026-11-25');
      expect(parsed.toString()).toBe('2026-11-25');
      expect([parsed.year, parsed.month, parsed.day]).toEqual([2026, 11, 25]);
    });

    it.each([
      ['an empty string', ''],
      ['single-digit month and day', '2026-1-5'],
      ['slashes', '2026/11/25'],
      ['no separators', '20261125'],
      ['a French day-first date', '25/11/2026'],
      ['a time of day', '2026-11-25T00:00'],
      ['a full ISO instant', '2026-11-25T00:00:00Z'],
      ['a leading space', ' 2026-11-25'],
      ['a trailing space', '2026-11-25 '],
      ['a five-digit year', '12026-11-25'],
      ['a negative year', '-2026-11-25'],
      ['non-ASCII digits', '２０２６-11-25'],
    ])('rejects %s', (_label, value) => {
      expectRejected(() => date(value), 'CALENDAR_DATE_INVALID');
    });

    it('rejects a value that is not a string', () => {
      expectRejected(
        () => CalendarDate.parse(new Date() as unknown as string),
        'CALENDAR_DATE_INVALID',
      );
    });

    it.each([
      ['month 00', '2026-00-10'],
      ['month 13', '2026-13-10'],
      ['day 00', '2026-11-00'],
      ['31 November', '2026-11-31'],
      ['30 February', '2024-02-30'],
      ['year 0000', '0000-01-01'],
    ])('rejects a day that does not exist: %s', (_label, value) => {
      expectRejected(() => date(value), 'CALENDAR_DATE_INVALID');
    });

    it.each([
      ['31 December', '2026-12-31'],
      ['31 January', '2026-01-31'],
      ['the first supported day', '0001-01-01'],
      ['the last supported day', '9999-12-31'],
    ])('accepts %s', (_label, value) => {
      expect(date(value).toString()).toBe(value);
    });
  });

  describe('leap years', () => {
    it.each([
      ['a leap year', '2024-02-29'],
      ['a century divisible by 400', '2000-02-29'],
    ])('accepts 29 February in %s', (_label, value) => {
      expect(date(value).toString()).toBe(value);
    });

    it.each([
      ['a common year', '2026-02-29'],
      ['a century not divisible by 400', '1900-02-29'],
    ])('rejects 29 February in %s', (_label, value) => {
      expectRejected(() => date(value), 'CALENDAR_DATE_INVALID');
    });
  });

  describe('database boundary (Prisma DATE)', () => {
    it('reads a Date at midnight UTC as its UTC day', () => {
      expect(CalendarDate.fromUtcDate(new Date('2026-11-25T00:00:00.000Z')).toString()).toBe(
        '2026-11-25',
      );
    });

    it('converts to a Date at midnight UTC', () => {
      expect(date('2026-11-25').toUtcDate().toISOString()).toBe('2026-11-25T00:00:00.000Z');
    });

    it('keeps years below 100 (Date.UTC would turn 0050 into 1950)', () => {
      const utc = date('0050-06-15').toUtcDate();
      expect(utc.toISOString()).toBe('0050-06-15T00:00:00.000Z');
      expect(CalendarDate.fromUtcDate(utc).toString()).toBe('0050-06-15');
    });

    it('returns a new Date each time, so callers cannot alter the date', () => {
      const value = date('2026-11-25');
      value.toUtcDate().setUTCFullYear(1999);
      expect(value.toUtcDate().toISOString()).toBe('2026-11-25T00:00:00.000Z');
    });

    it.each([
      ['a time of day (an instant, not a date)', new Date('2026-11-25T13:45:00.000Z')],
      ['one millisecond after midnight', new Date('2026-11-25T00:00:00.001Z')],
      ['one millisecond before midnight', new Date('2026-11-24T23:59:59.999Z')],
      ['an invalid Date', new Date('not a date')],
      ['a year after 9999', new Date('+010000-01-01T00:00:00.000Z')],
      ['a year before 0001', new Date('0000-12-31T00:00:00.000Z')],
    ])('rejects %s', (_label, value) => {
      expectRejected(() => CalendarDate.fromUtcDate(value), 'CALENDAR_DATE_INVALID');
    });

    it('rejects a value that is not a Date', () => {
      expectRejected(
        () => CalendarDate.fromUtcDate('2026-11-25' as unknown as Date),
        'CALENDAR_DATE_INVALID',
      );
    });
  });

  describe('comparison', () => {
    it.each([
      ['2026-11-24', '2026-11-25', -1],
      ['2026-11-25', '2026-11-25', 0],
      ['2027-01-01', '2026-12-31', 1],
      ['0999-12-31', '1000-01-01', -1],
    ] as const)('compares %s with %s as %i', (left, right, expected) => {
      expect(date(left).compare(date(right))).toBe(expected);
    });

    it('tells whether a date is before or after another (O3: credit date ≥ debit date)', () => {
      const debit = date('2026-11-24');
      const credit = date('2026-11-25');
      expect(debit.isBefore(credit)).toBe(true);
      expect(credit.isAfter(debit)).toBe(true);
      expect(credit.isBefore(debit)).toBe(false);
      expect(debit.isBefore(debit)).toBe(false);
      expect(debit.isAfter(debit)).toBe(false);
    });

    it('treats two dates of the same day as equal', () => {
      expect(date('2026-11-25').equals(date('2026-11-25'))).toBe(true);
      expect(date('2026-11-25').equals(date('2026-11-26'))).toBe(false);
    });
  });

  describe('serialisation', () => {
    it('serialises to a YYYY-MM-DD string (ADR 0012)', () => {
      expect(JSON.stringify({ date: date('2026-11-25') })).toBe('{"date":"2026-11-25"}');
    });
  });
});
