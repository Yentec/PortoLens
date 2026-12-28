import { describe, expect, it, vi } from 'vitest';

import { timeZones } from './time-zones';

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
