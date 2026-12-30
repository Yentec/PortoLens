import { describe, expect, it } from 'vitest';

import { labelSchema, noteSchema } from './operation-text.js';

describe('labelSchema (ADR 0045)', () => {
  it.each([1, 200])('accepts a label of %i characters, without the spaces around it', (length) => {
    expect(labelSchema.parse(`  ${'x'.repeat(length)} `)).toBe('x'.repeat(length));
  });

  it('writes the accents in one way, before it counts the characters', () => {
    expect(labelSchema.parse('e\u0301'.repeat(200))).toBe('\u00e9'.repeat(200));
  });

  it.each([
    ['nothing', '', 'too_small'],
    ['spaces only', ' \u00a0 ', 'too_small'],
    ['201 characters', 'x'.repeat(201), 'too_big'],
    ['null', null, 'invalid_type'],
  ])('refuses %s', (_label, label, code) => {
    expect(labelSchema.safeParse(label).error?.issues).toMatchObject([{ path: [], code }]);
  });
});

describe('noteSchema (ADR 0045)', () => {
  it.each([
    ['a note of 500 characters', ` ${'x'.repeat(500)} `, 'x'.repeat(500)],
    ['several lines', 'Birthday\nof Sam', 'Birthday\nof Sam'],
    ['an accent in two characters', 'Cafe\u0301', 'Caf\u00e9'],
    ['no note', null, null],
    ['an empty note, which is none', '', null],
    ['a note made of spaces, which is none', ' \n ', null],
  ])('accepts %s', (_label, note, expected) => {
    expect(noteSchema.parse(note)).toBe(expected);
  });

  it.each([
    ['501 characters', 'x'.repeat(501), 'too_big'],
    ['a note that is missing', undefined, 'invalid_type'],
  ])('refuses %s', (_label, note, code) => {
    expect(noteSchema.safeParse(note).error?.issues).toMatchObject([{ path: [], code }]);
  });
});
