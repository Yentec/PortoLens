import { describe, expect, it } from 'vitest';

import { idSchema } from './id.js';

describe('idSchema (ADR 0028)', () => {
  it.each([
    ['a UUIDv7, as the API generates them', '0193c4f2-7a1e-7c3d-9f00-2b8e5a6d4c10'],
    ['a UUID of another version', '8e03978e-40d5-43e8-bc93-6894a57f9324'],
  ])('accepts %s', (_label, id) => {
    expect(idSchema.parse(id)).toBe(id);
  });

  it('writes the digits in lower case, as the database does', () => {
    expect(idSchema.parse('0193C4F2-7A1E-7C3D-9F00-2B8E5A6D4C10')).toBe(
      '0193c4f2-7a1e-7c3d-9f00-2b8e5a6d4c10',
    );
  });

  it.each([
    ['any text', 'not-a-uuid'],
    ['a number', '42'],
    ['a UUID without hyphens, which PostgreSQL would accept', '0193c4f27a1e7c3d9f002b8e5a6d4c10'],
    [
      'a UUID between braces, which PostgreSQL would accept',
      '{0193c4f2-7a1e-7c3d-9f00-2b8e5a6d4c10}',
    ],
    ['a UUID followed by a NUL character', '0193c4f2-7a1e-7c3d-9f00-2b8e5a6d4c10\u0000'],
    ['an empty string', ''],
  ])('refuses %s', (_label, id) => {
    expect(idSchema.safeParse(id).success).toBe(false);
  });
});
