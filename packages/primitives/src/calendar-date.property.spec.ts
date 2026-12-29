import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { CalendarDate } from './calendar-date.js';

/**
 * Property tests: CalendarDate is checked against the JavaScript Date in UTC, which implements
 * the proleptic Gregorian calendar independently. Only UTC methods are used, so the machine's
 * time zone cannot influence the oracle.
 */

const MS_PER_DAY = 86_400_000;

/** Any day from 0001-01-01 to 9999-12-31, as a Date at midnight UTC. */
const utcMidnight = fc
  .date({
    min: new Date('0001-01-01T00:00:00.000Z'),
    max: new Date('9999-12-31T00:00:00.000Z'),
    noInvalidDate: true,
  })
  .map((value) => new Date(Math.floor(value.getTime() / MS_PER_DAY) * MS_PER_DAY));

const calendarDate = utcMidnight.map((value) => CalendarDate.fromUtcDate(value));

describe('CalendarDate properties', () => {
  it('converts to and from a Date at midnight UTC without changing the day', async () => {
    await fc.assert(
      fc.property(utcMidnight, (value) => {
        expect(CalendarDate.fromUtcDate(value).toUtcDate().getTime()).toBe(value.getTime());
      }),
    );
  });

  it('prints the same day as the UTC ISO string of the Date', async () => {
    await fc.assert(
      fc.property(utcMidnight, (value) => {
        const parsed = CalendarDate.fromUtcDate(value);
        expect(parsed.toString()).toBe(value.toISOString().slice(0, 10));
        expect([parsed.year, parsed.month, parsed.day]).toEqual([
          value.getUTCFullYear(),
          value.getUTCMonth() + 1,
          value.getUTCDate(),
        ]);
      }),
    );
  });

  it('reads back its own string unchanged (round trip)', async () => {
    await fc.assert(
      fc.property(calendarDate, (value) => {
        expect(CalendarDate.parse(value.toString()).equals(value)).toBe(true);
      }),
    );
  });

  it('orders dates like the instants of their midnight UTC', async () => {
    await fc.assert(
      fc.property(calendarDate, calendarDate, (a, b) => {
        const difference = a.toUtcDate().getTime() - b.toUtcDate().getTime();
        const expected = difference < 0 ? -1 : difference > 0 ? 1 : 0;
        expect(a.compare(b)).toBe(expected);
        expect(a.isBefore(b)).toBe(difference < 0);
        expect(a.isAfter(b)).toBe(difference > 0);
        expect(a.equals(b)).toBe(difference === 0);
      }),
    );
  });

  it('accepts a year-month-day exactly when the Gregorian calendar has that day', async () => {
    // Biased towards the tricky cases (century years, February, the last days of a month),
    // which uniform sampling would almost never reach.
    const parts = fc.tuple(
      fc.oneof(
        fc.integer({ min: 1, max: 9999 }),
        fc.integer({ min: 1, max: 99 }).map((century) => century * 100),
      ),
      fc.oneof(fc.integer({ min: 1, max: 12 }), fc.constant(2)),
      fc.oneof(fc.integer({ min: 1, max: 31 }), fc.integer({ min: 28, max: 31 })),
    );

    await fc.assert(
      fc.property(parts, ([year, month, day]) => {
        // Date rolls an overflowing day into the next month: the day exists if nothing rolled.
        const probe = new Date(0);
        probe.setUTCFullYear(year, month - 1, day);
        const exists = probe.getUTCMonth() === month - 1 && probe.getUTCDate() === day;

        const text = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        let accepted = true;
        try {
          CalendarDate.parse(text);
        } catch {
          accepted = false;
        }
        expect(accepted).toBe(exists);
      }),
    );
  });
});
