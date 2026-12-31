import { describe, expect, it, vi } from 'vitest';

import { timeZones, utcOffset } from './time-zones';

function browserIn(timeZone: string): void {
  const options = new Intl.DateTimeFormat().resolvedOptions();
  vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({
    ...options,
    timeZone,
  });
}

describe('timeZones (ADR 0036)', () => {
  it('starts with the time zone of the browser', () => {
    browserIn('America/New_York');

    const { names, detected } = timeZones();

    expect(detected).toBe('America/New_York');
    expect(names).toContain('Europe/Paris');
  });

  it('starts with the default one when the browser does not know where it is', () => {
    browserIn('Etc/Unknown');

    const { names, detected } = timeZones();

    expect(detected).toBe('Europe/Paris');
    expect(names).not.toContain('Etc/Unknown');
  });

  it('offers the one of the browser even when the list does not have it', () => {
    expect(Intl.supportedValuesOf('timeZone')).not.toContain('UTC');
    browserIn('UTC');

    const { names, detected } = timeZones();

    expect(detected).toBe('UTC');
    expect(names).toContain('UTC');
    expect(names).toEqual([...new Set(names)].sort());
  });
});

describe('utcOffset (ADR 0047)', () => {
  it.each([
    ['Europe/London', '2026-12-30', 'UTC+0'],
    ['Europe/London', '2026-07-01', 'UTC+1'],
    ['Europe/Paris', '2026-12-30', 'UTC+1'],
    ['Europe/Paris', '2026-07-01', 'UTC+2'],
    ['America/New_York', '2026-12-30', 'UTC-5'],
    ['Asia/Kathmandu', '2026-12-30', 'UTC+5:45'],
    ['UTC', '2026-12-30', 'UTC+0'],
  ])('tells the one of %s on %s', (timeZone, day, offset) => {
    expect(utcOffset(timeZone, new Date(day))).toBe(offset);
  });

  it('writes the zero that some browsers leave out', () => {
    vi.spyOn(Intl.DateTimeFormat.prototype, 'formatToParts').mockReturnValue([
      { type: 'timeZoneName', value: 'GMT' },
    ]);

    expect(utcOffset('Europe/London', new Date('2026-12-30'))).toBe('UTC+0');
  });

  it('knows every time zone of the list', () => {
    for (const name of timeZones().names) {
      expect(utcOffset(name, new Date())).toMatch(/^UTC[+-]\d{1,2}(:\d{2})?$/);
    }
  });
});
