import { describe, expect, it } from 'vitest';

import { IfMatchRequiredError, parseIfMatch } from './if-match.js';

describe('parseIfMatch', () => {
  it('reads the version that the API sent as an ETag', () => {
    expect(parseIfMatch('"1"')).toBe(1);
    expect(parseIfMatch('"2147483647"')).toBe(2_147_483_647);
  });

  it.each([
    ['a missing header', undefined],
    ['an empty one', ''],
    ['a version without quotes', '3'],
    ['any version', '*'],
    ['a weak tag, as a proxy may make them', 'W/"3"'],
    ['a list, or two headers, which Node.js joins', '"3", "4"'],
    ['zero', '"0"'],
    ['a version written in another way', '"03"'],
    ['a decimal number', '"3.0"'],
    ['a number too large for a version', '"12345678901"'],
    ['the tag of something else', '"abc"'],
  ])('refuses %s', (_label, header) => {
    expect(() => parseIfMatch(header)).toThrow(IfMatchRequiredError);
  });
});
