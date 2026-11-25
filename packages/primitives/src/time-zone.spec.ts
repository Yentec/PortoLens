import { describe, expect, it } from 'vitest';

import { isTimeZone } from './time-zone.js';

describe('isTimeZone', () => {
  it.each(['Europe/Paris', 'UTC', 'America/New_York', 'Asia/Kathmandu', 'Etc/GMT+1'])(
    'accepts the IANA time zone %s',
    (value) => {
      expect(isTimeZone(value)).toBe(true);
    },
  );

  it('accepts a name in another case, as Intl does', () => {
    expect(isTimeZone('europe/paris')).toBe(true);
  });

  it.each([
    ['an empty string', ''],
    ['a misspelt name', 'Europe/Pariss'],
    ['an unknown name', 'Mars/Olympus'],
    ['a positive fixed offset (no daylight saving time)', '+01:00'],
    ['a negative fixed offset (no daylight saving time)', '-05:00'],
  ])('rejects %s', (_label, value) => {
    expect(isTimeZone(value)).toBe(false);
  });

  it.each([
    ['a number', 1],
    ['null', null],
    ['undefined', undefined],
  ])('rejects %s', (_label, value) => {
    expect(isTimeZone(value)).toBe(false);
  });
});
