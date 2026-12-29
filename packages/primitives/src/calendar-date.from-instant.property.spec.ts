import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { CalendarDate } from './calendar-date.js';

/**
 * Oracle: the Temporal API, an independent implementation of time zone rules available in
 * Node.js 26. It is used by tests only: production code cannot rely on it because Safari does
 * not ship it. Typed here, locally, so that the package's `lib` never includes Temporal.
 */
interface TemporalOracle {
  Instant: {
    fromEpochMilliseconds(epochMilliseconds: number): {
      toZonedDateTimeISO(timeZone: string): { toPlainDate(): { toString(): string } };
    };
  };
}

const { Temporal } = globalThis as unknown as { Temporal: TemporalOracle };

/** Zones chosen for their quirks: half- and quarter-hour offsets, 30-minute DST, date line. */
const timeZone = fc.constantFrom(
  'UTC',
  'Europe/Paris',
  'America/New_York',
  'America/St_Johns', // UTC−3:30, with DST
  'Asia/Kolkata', // UTC+5:30
  'Asia/Kathmandu', // UTC+5:45
  'Australia/Lord_Howe', // UTC+10:30, 30-minute DST
  'Pacific/Chatham', // UTC+12:45, with DST
  'Pacific/Kiritimati', // UTC+14
  'Pacific/Pago_Pago', // UTC−11
);

const instant = fc.date({
  min: new Date('1900-01-01T00:00:00.000Z'),
  max: new Date('2100-12-31T23:59:59.999Z'),
  noInvalidDate: true,
});

describe('CalendarDate.fromInstant properties', () => {
  it('gives the same date as Temporal for any instant in any time zone', async () => {
    await fc.assert(
      fc.property(instant, timeZone, (value, zone) => {
        const expected = Temporal.Instant.fromEpochMilliseconds(value.getTime())
          .toZonedDateTimeISO(zone)
          .toPlainDate()
          .toString();
        expect(CalendarDate.fromInstant(value, zone).toString()).toBe(expected);
      }),
      { numRuns: 1000 },
    );
  });

  it('gives the UTC day of the instant in the UTC time zone', async () => {
    await fc.assert(
      fc.property(instant, (value) => {
        expect(CalendarDate.fromInstant(value, 'UTC').toString()).toBe(
          value.toISOString().slice(0, 10),
        );
      }),
    );
  });
});
