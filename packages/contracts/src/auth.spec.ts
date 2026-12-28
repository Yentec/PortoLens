import { describe, expect, it } from 'vitest';

import { signInRequestSchema } from './auth.js';

const REQUEST = { email: 'user@example.test', password: 'correct horse battery', language: 'en' };

describe('signInRequestSchema (ADR 0033)', () => {
  it.each([
    ['an ordinary request', {}],
    ['a password too short for an account: it is only a wrong one', { password: 'x' }],
    ['the longest password', { password: 'x'.repeat(128) }],
  ])('accepts %s', (_label, change) => {
    const request = { ...REQUEST, ...change };

    expect(signInRequestSchema.parse(request)).toEqual(request);
  });

  it('keeps the spaces of a password: they are part of it', () => {
    const request = { ...REQUEST, password: ' correct horse ' };

    expect(signInRequestSchema.parse(request).password).toBe(' correct horse ');
  });

  it.each([
    ['something that is not an address', { email: 'user' }, 'email'],
    ['an address longer than SMTP allows', { email: `${'a'.repeat(243)}@example.test` }, 'email'],
    ['an empty password', { password: '' }, 'password'],
    ['a password longer than any account can have', { password: 'x'.repeat(129) }, 'password'],
    ['a language that is not translated', { language: 'de' }, 'language'],
    ['no language', { language: undefined }, 'language'],
  ])('refuses %s', (_label, change, property) => {
    const { error } = signInRequestSchema.safeParse({ ...REQUEST, ...change });

    expect(error?.issues.map(({ path }) => path)).toEqual([[property]]);
  });

  it('refuses a property that it does not know', () => {
    expect(signInRequestSchema.safeParse({ ...REQUEST, rememberMe: true }).success).toBe(false);
  });
});
