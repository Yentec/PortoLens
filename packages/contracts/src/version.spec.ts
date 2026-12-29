import { describe, expect, it } from 'vitest';

import { versionSchema } from './version.js';

describe('versionSchema (ADR 0038)', () => {
  it('accepts a whole number from 1', () => {
    expect(versionSchema.parse(1)).toBe(1);
    expect(versionSchema.parse(42)).toBe(42);
  });

  it.each([
    ['zero', 0],
    ['a negative number', -1],
    ['a decimal number', 1.5],
    ['a string', '1'],
  ])('refuses %s', (_label, version) => {
    expect(versionSchema.safeParse(version).success).toBe(false);
  });
});
