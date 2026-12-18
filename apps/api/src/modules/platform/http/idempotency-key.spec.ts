import { describe, expect, it } from 'vitest';

import { parseIdempotencyKey } from './idempotency-key.js';

const KEY = '8e03978e-40d5-43e8-bc93-6894a57f9324';

describe('parseIdempotencyKey', () => {
  it('reads a UUID between quotes, as the IETF draft writes it', () => {
    expect(parseIdempotencyKey(`"${KEY}"`)).toBe(KEY);
  });

  it.each([
    ['a missing header', undefined],
    ['an empty one', ''],
    ['a key without quotes', KEY],
    ['a key that is not a UUID', '"payment-1"'],
    ['a UUID with something around it', `"x${KEY}"`],
    ['parameters after the key', `"${KEY}";a=1`],
    ['two headers, which Node.js joins', `"${KEY}", "${KEY}"`],
  ])('refuses %s', (_label, header) => {
    expect(() => parseIdempotencyKey(header)).toThrow(
      expect.objectContaining({ code: 'IDEMPOTENCY_KEY_INVALID' }),
    );
  });
});
