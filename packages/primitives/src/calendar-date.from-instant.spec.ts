import { describe, expect, it } from 'vitest';

import { CalendarDate } from './calendar-date.js';
import { expectRejected } from './testing/primitive-error-assertions.js';

/** Calendar date in `timeZone` at the UTC instant `iso`, as a string. */
const dateAt = (iso: string, timeZone: string): string =>
  CalendarDate.fromInstant(new Date(iso), timeZone).toString();

describe('CalendarDate.fromInstant', () => {
  it('uses the workspace time zone, not UTC: 00:30 in Paris is already the next day (ADR 0005)', () => {
    const instant = '2026-11-24T23:30:00.000Z';
    expect(dateAt(instant, 'UTC')).toBe('2026-11-24');
    expect(dateAt(instant, 'Europe/Paris')).toBe('2026-11-25');
  });

  it('follows a time zone west of UTC, where the day changes later', () => {
    // 01:00 UTC on the 25th is still 20:00 on the 24th in New York (UTC−5 in November).
    expect(dateAt('2026-11-25T01:00:00.000Z', 'America/New_York')).toBe('2026-11-24');
  });

  describe('daylight saving time in Europe/Paris (ADR 0015)', () => {
    it.each([
      [
        'last instant of the 28th, before spring forward (UTC+1)',
        '2026-03-28T22:59:59.999Z',
        '2026-03-28',
      ],
      [
        'midnight on the 29th, before spring forward (UTC+1)',
        '2026-03-28T23:00:00.000Z',
        '2026-03-29',
      ],
      [
        'last instant of the 29th, after spring forward (UTC+2)',
        '2026-03-29T21:59:59.999Z',
        '2026-03-29',
      ],
      [
        'midnight on the 30th, after spring forward (UTC+2)',
        '2026-03-29T22:00:00.000Z',
        '2026-03-30',
      ],
      [
        'last instant of 24 October, before fall back (UTC+2)',
        '2026-10-24T21:59:59.999Z',
        '2026-10-24',
      ],
      [
        'midnight on 25 October, before fall back (UTC+2)',
        '2026-10-24T22:00:00.000Z',
        '2026-10-25',
      ],
      [
        'last instant of 25 October, after fall back (UTC+1)',
        '2026-10-25T22:59:59.999Z',
        '2026-10-25',
      ],
      ['midnight on 26 October, after fall back (UTC+1)', '2026-10-25T23:00:00.000Z', '2026-10-26'],
    ])('%s', (_label, instant, expected) => {
      expect(dateAt(instant, 'Europe/Paris')).toBe(expected);
    });
  });

  it('gives dates two days apart on both sides of the date line at the same instant', () => {
    const instant = '2026-11-25T10:30:00.000Z';
    expect(dateAt(instant, 'Pacific/Kiritimati')).toBe('2026-11-26'); // UTC+14: 00:30
    expect(dateAt(instant, 'Pacific/Pago_Pago')).toBe('2026-11-24'); // UTC−11: 23:30
  });

  it('handles offsets that are not whole hours (Asia/Kathmandu, UTC+5:45)', () => {
    expect(dateAt('2026-11-25T18:14:59.999Z', 'Asia/Kathmandu')).toBe('2026-11-25');
    expect(dateAt('2026-11-25T18:15:00.000Z', 'Asia/Kathmandu')).toBe('2026-11-26');
  });

  it.each([
    ['an unknown time zone', 'Europe/Pariss'],
    ['an empty time zone', ''],
    ['a fixed offset', '+01:00'],
  ])('rejects %s', (_label, timeZone) => {
    expectRejected(
      () => CalendarDate.fromInstant(new Date('2026-11-25T12:00:00.000Z'), timeZone),
      'TIME_ZONE_INVALID',
    );
  });

  it.each([
    ['an invalid Date', new Date('not a date')],
    ['a value that is not a Date', '2026-11-25T12:00:00.000Z' as unknown as Date],
    ['an instant before year 0001', new Date('-000001-06-01T00:00:00.000Z')],
    ['an instant after year 9999', new Date('+010000-01-02T00:00:00.000Z')],
  ])('rejects %s', (_label, instant) => {
    expectRejected(() => CalendarDate.fromInstant(instant, 'UTC'), 'CALENDAR_DATE_INVALID');
  });
});
