import { describe, expect, it } from 'vitest';

import { signInRequestSchema, signUpRequestSchema, verifyEmailRequestSchema } from './auth.js';

const REQUEST = { email: 'user@example.test', password: 'correct horse battery', language: 'en' };

describe('signUpRequestSchema (ADR 0033)', () => {
  it.each([12, 128])('accepts a password of %i characters', (length) => {
    const request = { ...REQUEST, password: 'x'.repeat(length) };

    expect(signUpRequestSchema.parse(request)).toEqual(request);
  });

  it.each([
    ['a password of 11 characters', { password: 'x'.repeat(11) }, 'password'],
    ['a password of 129 characters', { password: 'x'.repeat(129) }, 'password'],
    ['something that is not an address', { email: 'user' }, 'email'],
    ['no language', { language: undefined }, 'language'],
  ])('refuses %s', (_label, change, property) => {
    const { error } = signUpRequestSchema.safeParse({ ...REQUEST, ...change });

    expect(error?.issues.map(({ path }) => path)).toEqual([[property]]);
  });

  it('refuses a property that it does not know', () => {
    expect(signUpRequestSchema.safeParse({ ...REQUEST, emailVerified: true }).success).toBe(false);
  });
});

describe('verifyEmailRequestSchema (ADR 0033)', () => {
  const VERIFICATION = { token: 'header.payload.signature', password: 'correct horse battery' };

  it('accepts a token with the password of the account', () => {
    expect(verifyEmailRequestSchema.parse(VERIFICATION)).toEqual(VERIFICATION);
  });

  it.each([
    ['no password: the link alone is not enough', { password: undefined }, ['password']],
    ['an empty token', { token: '' }, ['token']],
    ['a token longer than any we send', { token: 'x'.repeat(2_001) }, ['token']],
    ['a property that it does not know', { email: 'user@example.test' }, []],
  ])('refuses %s', (_label, change, path) => {
    const { error } = verifyEmailRequestSchema.safeParse({ ...VERIFICATION, ...change });

    expect(error?.issues.map((issue) => issue.path)).toEqual([path]);
  });
});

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
