import { afterEach, describe, expect, it, vi } from 'vitest';

import { SystemClock } from './system-clock.js';

describe('SystemClock', () => {
  const clock = new SystemClock();

  afterEach(() => {
    vi.useRealTimers();
  });

  it('gives the time of the machine, and today from it', () => {
    vi.useFakeTimers({ now: new Date('2026-03-29T22:00:00Z') });

    expect(clock.now().toISOString()).toBe('2026-03-29T22:00:00.000Z');
    expect(clock.today('Europe/Paris').toString()).toBe('2026-03-30');
  });

  it('gives a new date on every call, so a caller cannot change the next one', () => {
    const first = clock.now();
    first.setUTCFullYear(1999);

    expect(clock.now()).not.toBe(first);
    expect(clock.now().getUTCFullYear()).toBeGreaterThan(2025);
  });
});
