import { PRIMITIVE_ERROR_CODES } from '@portolens/primitives';
import { describe, expect, it } from 'vitest';

import { ERROR_CODES } from './error-codes.js';

describe('ERROR_CODES', () => {
  it('includes every code raised by @portolens/primitives', () => {
    expect(ERROR_CODES).toEqual(expect.arrayContaining([...PRIMITIVE_ERROR_CODES]));
  });

  it('uses UPPER_SNAKE codes, the API format for enumerations (ADR 0012)', () => {
    for (const code of ERROR_CODES) {
      expect(code).toMatch(/^[A-Z]+(_[A-Z]+)*$/);
    }
  });

  it('lists each code once', () => {
    expect(new Set(ERROR_CODES).size).toBe(ERROR_CODES.length);
  });
});
