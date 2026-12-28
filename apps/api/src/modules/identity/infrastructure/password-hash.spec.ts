import { describe, expect, it } from 'vitest';

import { hashPassword, UnreadablePasswordHashError, verifyPassword } from './password-hash.js';

const PASSWORD = 'correct horse battery';

describe('password hash', () => {
  it('uses argon2id with the OWASP parameters, a 16-byte salt and a 32-byte tag', async () => {
    // 16 and 32 bytes are 22 and 43 characters of base64 without padding.
    expect(await hashPassword(PASSWORD)).toMatch(
      /^\$argon2id\$v=19\$m=19456,t=2,p=1\$[A-Za-z0-9+/]{22}\$[A-Za-z0-9+/]{43}$/,
    );
  });

  it('never gives the same hash twice', async () => {
    expect(await hashPassword(PASSWORD)).not.toBe(await hashPassword(PASSWORD));
  });

  it('accepts the password and refuses any other', async () => {
    const hash = await hashPassword(PASSWORD);

    expect(await verifyPassword(PASSWORD, hash)).toBe(true);
    expect(await verifyPassword('Correct horse battery', hash)).toBe(false);
    expect(await verifyPassword('', hash)).toBe(false);
  });

  it('accepts a password whose accents are typed another way', async () => {
    const composed = 'mot de passe préféré'.normalize('NFC');
    const decomposed = composed.normalize('NFD');
    expect(decomposed).not.toBe(composed);

    expect(await verifyPassword(decomposed, await hashPassword(composed))).toBe(true);
    expect(await verifyPassword(composed, await hashPassword(decomposed))).toBe(true);
  });

  it('reads the hash of the reference implementation, whose parameters are not ours', async () => {
    // Test vector of phc-winner-argon2: 64 MiB, an 8-byte salt ("somesalt").
    const reference =
      '$argon2id$v=19$m=65536,t=2,p=1$c29tZXNhbHQ$CTFhFdXPJO1aFaMaO6Mm5c8y7cJHAph8ArZWb2GRPPc';

    expect(await verifyPassword('password', reference)).toBe(true);
    expect(await verifyPassword('Password', reference)).toBe(false);
  });

  it.each([
    ['the default scrypt of Better Auth', `${'0a'.repeat(16)}:${'0b'.repeat(64)}`],
    ['argon2i', '$argon2i$v=19$m=65536,t=2,p=1$c29tZXNhbHQ$CTFhFdXPJO1aFaMaO6Mm5c8y7cJHAph8'],
    ['an empty tag', '$argon2id$v=19$m=19456,t=2,p=1$c29tZXNhbHQ$'],
    ['nothing', ''],
  ])('refuses to read %s, without repeating it', async (_case, hash) => {
    const error = await verifyPassword(PASSWORD, hash).catch((thrown: unknown) => thrown);

    expect(error).toBeInstanceOf(UnreadablePasswordHashError);
    expect((error as Error).message).toBe(
      'The stored password hash is not an argon2id PHC string.',
    );
  });
});
