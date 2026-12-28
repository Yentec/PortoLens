import { describe, expect, it } from 'vitest';

import { Clock } from '../../platform/application/clock.js';
import { EmailQuota } from './email-quota.js';

const MINUTE = 60_000;

/** A clock that the test moves. */
class MovingClock extends Clock {
  time = Date.parse('2026-12-28T10:00:00Z');

  now(): Date {
    return new Date(this.time);
  }
}

describe('EmailQuota (ADR 0033)', () => {
  function start() {
    const clock = new MovingClock();
    const quota = new EmailQuota(clock);
    const take = (address: string, times: number) =>
      Array.from({ length: times }, () => quota.take(address));
    return { clock, quota, take };
  }

  it('allows five emails an hour to one address', () => {
    const { take } = start();

    expect(take('a@example.test', 6)).toEqual([true, true, true, true, true, false]);
  });

  it('counts each address on its own', () => {
    const { take } = start();
    take('a@example.test', 6);

    expect(take('b@example.test', 1)).toEqual([true]);
  });

  it('allows the address again an hour after its first email, refused ones not counted', () => {
    const { clock, take } = start();
    take('a@example.test', 5);

    clock.time += 59 * MINUTE;
    expect(take('a@example.test', 1)).toEqual([false]);

    clock.time += MINUTE;
    expect(take('a@example.test', 6)).toEqual([true, true, true, true, true, false]);
  });

  it('forgets an address after its hour', () => {
    const { clock, quota, take } = start();
    take('a@example.test', 1);
    clock.time += 30 * MINUTE;
    take('b@example.test', 1);
    expect(quota.size).toBe(2);

    clock.time += 30 * MINUTE;
    take('c@example.test', 1);
    expect(quota.size).toBe(2);
  });
});
