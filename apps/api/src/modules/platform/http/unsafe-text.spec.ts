import { describe, expect, it } from 'vitest';

import { findUnsafeText, isUnsafeText } from './unsafe-text.js';

describe('isUnsafeText (ADR 0028)', () => {
  it.each([
    ['a NUL character', 'a\u0000b'],
    ['a lone high surrogate', 'a\uD800b'],
    ['a lone low surrogate', 'a\uDE00b'],
    ['surrogates in the wrong order', '\uDE00\uD83D'],
  ])('refuses %s', (_label, text) => {
    expect(isUnsafeText(text)).toBe(true);
  });

  it.each([
    ['plain text', 'Groceries'],
    ['accents', 'Dépenses'],
    ['a surrogate pair', '\uD83D\uDE00'],
    ['other control characters', '\t\n\u0001'],
    ['the replacement character', '\uFFFD'],
    ['empty text', ''],
  ])('accepts %s', (_label, text) => {
    expect(isUnsafeText(text)).toBe(false);
  });
});

describe('findUnsafeText (ADR 0028)', () => {
  it('finds nothing in an input without unsafe text', () => {
    const input = { label: 'Café 😀', lines: [{ amount: '-12.50', tags: ['a'] }], count: 3 };

    expect(findUnsafeText(input)).toEqual([]);
  });

  it.each([null, undefined, 42, true, 'safe'])('accepts a bare %s', (input) => {
    expect(findUnsafeText(input)).toEqual([]);
  });

  it('reports a bare unsafe string at the root', () => {
    expect(findUnsafeText('a\u0000')).toEqual([{ path: [], code: 'invalid_format' }]);
  });

  it('reports values and keys at their own path, in the order of the input', () => {
    const input = {
      label: 'a\u0000',
      lines: [{ amount: '1' }, { amount: '\uD800', ['note\u0000']: 'x\u0000' }],
      ['tag\uDE00']: 1,
    };

    expect(findUnsafeText(input)).toEqual([
      { path: ['label'], code: 'invalid_format' },
      { path: ['lines', 1, 'amount'], code: 'invalid_format' },
      { path: ['lines', 1, 'note\u0000'], code: 'invalid_key' },
      { path: ['lines', 1, 'note\u0000'], code: 'invalid_format' },
      { path: ['tag\uDE00'], code: 'invalid_key' },
    ]);
  });

  it('reads objects without a prototype, as Express builds the query', () => {
    const query = Object.assign(Object.create(null) as object, { search: 'a\u0000' });

    expect(findUnsafeText(query)).toEqual([{ path: ['search'], code: 'invalid_format' }]);
  });

  it('walks an input nested deeper than the call stack allows', () => {
    const depth = 50_000;
    let input: unknown = 'a\u0000';
    for (let level = 0; level < depth; level += 1) {
      input = [input];
    }

    const errors = findUnsafeText(input);

    expect(errors).toEqual([
      { path: Array.from({ length: depth }, () => 0), code: 'invalid_format' },
    ]);
  });

  it('walks a wide array without spreading it into one call', () => {
    const input = Array.from({ length: 200_000 }, (_value, index) =>
      index === 199_999 ? 'a\u0000' : 'b',
    );

    expect(findUnsafeText(input)).toEqual([{ path: [199_999], code: 'invalid_format' }]);
  });
});
