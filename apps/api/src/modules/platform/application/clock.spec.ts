import { describe, expect, it } from 'vitest';

import { FixedClock } from '../../../../test/support/fixed-clock.js';

/** "Today" at the UTC instant `iso`, in `timeZone`, as a string. */
const todayAt = (iso: string, timeZone: string): string =>
  new FixedClock(iso).today(timeZone).toString();

describe('Clock', () => {
  it('gives today in the time zone of the workspace, not in UTC (ADR 0005)', () => {
    expect(todayAt('2026-11-24T23:30:00Z', 'UTC')).toBe('2026-11-24');
    expect(todayAt('2026-11-24T23:30:00Z', 'Europe/Paris')).toBe('2026-11-25');
  });

  // Midnight in Paris is 23:00 UTC in winter (UTC+1) and 22:00 UTC in summer (UTC+2).
  it.each([
    ['before midnight, the day of the spring change', '2026-03-29T21:59:59.999Z', '2026-03-29'],
    ['at midnight, the day after the spring change', '2026-03-29T22:00:00Z', '2026-03-30'],
    ['before midnight, the day of the autumn change', '2026-10-25T22:59:59.999Z', '2026-10-25'],
    ['at midnight, the day after the autumn change', '2026-10-25T23:00:00Z', '2026-10-26'],
  ])('follows daylight saving time in Europe/Paris: %s', (_, instant, today) => {
    expect(todayAt(instant, 'Europe/Paris')).toBe(today);
  });

  it('refuses an unknown time zone instead of guessing one', () => {
    const clock = new FixedClock('2026-11-24T23:30:00Z');

    expect(() => clock.today('Europe/Atlantis')).toThrow(
      expect.objectContaining({ code: 'TIME_ZONE_INVALID' }),
    );
  });
});

describe('FixedClock', () => {
  it('stays at its instant, even when a caller changes the date it was given', () => {
    const clock = new FixedClock('2026-03-29T22:00:00Z');

    clock.now().setUTCFullYear(1999);

    expect(clock.now().toISOString()).toBe('2026-03-29T22:00:00.000Z');
  });

  it('refuses an instant without its offset, which would be read in local time', () => {
    expect(() => new FixedClock('2026-03-29T22:00:00')).toThrow(RangeError);
    expect(() => new FixedClock('March 29, 2026')).toThrow(RangeError);
  });
});
