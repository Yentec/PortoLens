import { describe, expect, it } from 'vitest';

import { ConcurrentModificationError, expectVersion } from './concurrent-modification.error.js';

describe('expectVersion', () => {
  it('accepts the version that the client read', () => {
    expect(() => {
      expectVersion({ version: 3 }, 3);
    }).not.toThrow();
  });

  it.each([
    ['older', 2],
    ['newer, which the API never gave', 4],
  ])('refuses a version that is %s', (_label, expected) => {
    expect(() => {
      expectVersion({ version: 3 }, expected);
    }).toThrow(ConcurrentModificationError);
  });
});
