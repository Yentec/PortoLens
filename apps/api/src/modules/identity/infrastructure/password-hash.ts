import { argon2, randomBytes, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

import { normalizePassword } from './normalize-password.js';

const deriveKey = promisify(argon2);

/** OWASP parameters for argon2id: 19 MiB, 2 passes, 1 lane (ADR 0029). A test pins them. */
const MEMORY_KIB = 19_456;
const PASSES = 2;
const LANES = 1;
const SALT_BYTES = 16;
const TAG_BYTES = 32;

const PHC_STRING =
  /^\$argon2id\$v=19\$m=(?<memory>\d+),t=(?<passes>\d+),p=(?<lanes>\d+)\$(?<salt>[A-Za-z0-9+/]+)\$(?<tag>[A-Za-z0-9+/]+)$/;

/** Hashes a password with a random salt: `$argon2id$v=19$m=19456,t=2,p=1$<salt>$<tag>`. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_BYTES);
  const tag = await deriveKey('argon2id', {
    message: normalizePassword(password),
    nonce: salt,
    memory: MEMORY_KIB,
    passes: PASSES,
    parallelism: LANES,
    tagLength: TAG_BYTES,
  });
  return `$argon2id$v=19$m=${MEMORY_KIB},t=${PASSES},p=${LANES}$${encode(salt)}$${encode(tag)}`;
}

/**
 * Whether the password is the one that was hashed. The parameters come from the stored hash, so
 * that stronger ones can be used later without breaking the existing passwords.
 *
 * @throws UnreadablePasswordHashError
 */
export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  const { memory, passes, lanes, salt, tag } = PHC_STRING.exec(hash)?.groups ?? {};
  if (salt === undefined || tag === undefined) {
    throw new UnreadablePasswordHashError();
  }
  const expected = Buffer.from(tag, 'base64');
  const actual = await deriveKey('argon2id', {
    message: normalizePassword(password),
    nonce: Buffer.from(salt, 'base64'),
    memory: Number(memory),
    passes: Number(passes),
    parallelism: Number(lanes),
    tagLength: expected.length,
  });
  return timingSafeEqual(actual, expected);
}

/** A stored hash is not one of ours: a bug, never a wrong password. */
export class UnreadablePasswordHashError extends Error {
  override readonly name = 'UnreadablePasswordHashError';

  constructor() {
    super('The stored password hash is not an argon2id PHC string.');
  }
}

/** Base64 without padding, as PHC strings are written. */
function encode(bytes: Buffer): string {
  return bytes.toString('base64').replace(/=+$/, '');
}
