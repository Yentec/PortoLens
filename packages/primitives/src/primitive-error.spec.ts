import { describe, expect, it } from 'vitest';

import { DomainError } from './domain-error.js';
import { PRIMITIVE_ERROR_CODES, PrimitiveError } from './primitive-error.js';

describe('PRIMITIVE_ERROR_CODES', () => {
  it('lists each code once', () => {
    expect(new Set(PRIMITIVE_ERROR_CODES).size).toBe(PRIMITIVE_ERROR_CODES.length);
  });

  it('uses UPPER_SNAKE codes, the API format for enumerations (ADR 0012)', () => {
    for (const code of PRIMITIVE_ERROR_CODES) {
      expect(code).toMatch(/^[A-Z]+(_[A-Z]+)*$/);
    }
  });
});

describe('PrimitiveError', () => {
  it('carries its code and params and is a DomainError (422 in the API)', () => {
    const error = new PrimitiveError('MONEY_SCALE_EXCEEDED', 'Too many decimals.', { scale: 2 });

    expect(error).toBeInstanceOf(DomainError);
    expect(error.name).toBe('PrimitiveError');
    expect(error.code).toBe('MONEY_SCALE_EXCEEDED');
    expect(error.params).toEqual({ scale: 2 });
    expect(error.message).toBe('Too many decimals.');
  });

  it('defaults to empty params', () => {
    expect(new PrimitiveError('TIME_ZONE_INVALID', 'Unknown time zone.').params).toEqual({});
  });
});
