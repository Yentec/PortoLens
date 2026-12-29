import { describe, expect, it } from 'vitest';

import { nameSchema } from './name.js';

describe('nameSchema (ADR 0040)', () => {
  it.each([1, 100])('accepts a name of %i characters', (length) => {
    expect(nameSchema.parse('x'.repeat(length))).toBe('x'.repeat(length));
  });

  it('removes the spaces around the name, and does not count them', () => {
    expect(nameSchema.parse(`  ${'x'.repeat(100)} `)).toBe('x'.repeat(100));
  });

  it('K1: writes the accents in one way, before it counts the characters', () => {
    expect(nameSchema.parse('Cafe\u0301')).toBe('Caf\u00e9');
    expect(nameSchema.parse('e\u0301'.repeat(100))).toBe('\u00e9'.repeat(100));
  });

  it.each([
    ['nothing', '', 'too_small'],
    ['spaces only', ' \u00a0 ', 'too_small'],
    ['101 characters', 'x'.repeat(101), 'too_big'],
  ])('refuses %s', (_label, name, code) => {
    expect(nameSchema.safeParse(name).error?.issues).toMatchObject([{ path: [], code }]);
  });
});
