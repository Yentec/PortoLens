import { describe, expect, it } from 'vitest';

import { UuidV7IdGenerator } from './uuid-v7-id-generator.js';

/** RFC 9562 layout: version nibble 7, variant bits 10 (hex 8, 9, a or b). */
const UUID_V7_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/** The 48-bit Unix timestamp in milliseconds at the start of a UUIDv7. */
function timestampOf(id: string): number {
  return Number.parseInt(id.replaceAll('-', '').slice(0, 12), 16);
}

describe('UuidV7IdGenerator', () => {
  const generator = new UuidV7IdGenerator();

  it('generates RFC 9562 version 7 UUIDs in lower case', () => {
    expect(generator.next()).toMatch(UUID_V7_PATTERN);
  });

  it('is strictly increasing, even within the same millisecond (ADR 0003)', () => {
    const ids = Array.from({ length: 10_000 }, () => generator.next());

    const sameMillisecond = ids.filter(
      (id, index) => index > 0 && timestampOf(id) === timestampOf(ids[index - 1] ?? ''),
    ).length;
    const outOfOrder = ids.filter((id, index) => index > 0 && id <= (ids[index - 1] ?? ''));

    // Guards the test itself: most pairs must share a millisecond, or it would prove nothing.
    expect(sameMillisecond).toBeGreaterThan(ids.length / 2);
    expect(outOfOrder).toEqual([]);
  });

  it('never repeats an identifier', () => {
    const ids = Array.from({ length: 10_000 }, () => generator.next());

    expect(new Set(ids).size).toBe(ids.length);
  });

  it('encodes the generation time in its first 48 bits', () => {
    const before = Date.now();
    const id = generator.next();
    const after = Date.now();

    expect(timestampOf(id)).toBeGreaterThanOrEqual(before);
    expect(timestampOf(id)).toBeLessThanOrEqual(after);
  });
});
