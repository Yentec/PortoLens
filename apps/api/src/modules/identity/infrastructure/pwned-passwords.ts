import { createHash } from 'node:crypto';

import { Injectable, Logger } from '@nestjs/common';

import { describeError } from '../../platform/application/describe-error.js';
import { BreachedPasswords } from '../application/breached-passwords.js';
import { normalizePassword } from './normalize-password.js';

const RANGE_URL = 'https://api.pwnedpasswords.com/range/';

/** For the whole answer. It usually takes less than 200 ms. */
const TIMEOUT_MS = 2_000;

const PREFIX_LENGTH = 5;

/** `<the other 35 digits of the SHA-1>:<number of times it was seen>`, one per line. */
const LINE = /^([0-9A-F]{35}):(\d+)$/;

/**
 * Asks Pwned Passwords (Have I Been Pwned), without telling it the password: it receives the first
 * 5 digits of a SHA-1 and answers with every known hash that starts with them, about 2,000.
 */
@Injectable()
export class PwnedPasswords extends BreachedPasswords {
  private readonly logger = new Logger(PwnedPasswords.name);

  async includes(password: string): Promise<boolean> {
    // SHA-1 is what the service indexes: it protects nothing here, and is stored nowhere.
    const hash = createHash('sha1').update(normalizePassword(password)).digest('hex').toUpperCase();
    const timeout = AbortSignal.timeout(TIMEOUT_MS);
    try {
      const response = await fetch(RANGE_URL + hash.slice(0, PREFIX_LENGTH), {
        // Adds a random number of lines, seen 0 times: the size of the answer, visible on the
        // network, no longer tells which prefix was asked for.
        headers: { 'Add-Padding': 'true' },
        redirect: 'error',
        signal: timeout,
      });
      if (!response.ok) {
        return this.unknown(`HTTP ${response.status}`);
      }
      const lines = (await response.text()).trim().split(/\r?\n/);
      const suffix = hash.slice(PREFIX_LENGTH);
      let found = false;
      for (const line of lines) {
        const [, knownSuffix, count] = LINE.exec(line) ?? [];
        if (knownSuffix === undefined) {
          return this.unknown('unexpected content');
        }
        found ||= knownSuffix === suffix && Number(count) > 0;
      }
      return found;
    } catch (error) {
      return this.unknown(timeout.aborted ? 'no answer in time' : describeFailure(error));
    }
  }

  /** The password is accepted, and the log tells that it was not checked. */
  private unknown(reason: string): false {
    this.logger.warn(`Password accepted without looking for it in breaches: ${reason}`);
    return false;
  }
}

/** `fetch` rejects with a bare TypeError: the reason (ECONNREFUSED…) is in its cause. */
function describeFailure(error: unknown): string {
  return describeError(error instanceof Error ? (error.cause ?? error) : error).summary;
}
