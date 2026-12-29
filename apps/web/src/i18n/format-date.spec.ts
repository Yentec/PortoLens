import { describe, expect, it } from 'vitest';

import { formatDate } from './format-date';

describe('formatDate (ADR 0043)', () => {
  it.each([
    ['en', '2026-12-01', 'December 1, 2026'],
    ['fr', '2026-12-01', '1 décembre 2026'],
    ['fr', '1900-01-01', '1 janvier 1900'],
  ] as const)('writes dates in %s: %s', (language, date, text) => {
    expect(formatDate(date, language)).toBe(text);
  });
});
