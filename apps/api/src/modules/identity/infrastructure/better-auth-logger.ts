import type { Logger } from '@nestjs/common';
import type { BetterAuthOptions } from 'better-auth/minimal';

import { describeError } from '../../platform/application/describe-error.js';

/**
 * The messages of Better Auth 1.7 that may be logged as they are: fixed texts, on the paths we use.
 * Others hold an email, or the message of a database error.
 */
const FIXED_MESSAGES = new Set<unknown>([
  'Credential account not found',
  'Failed to create session',
  'Failed to create user',
  'Failed to delete session from database',
  'Failed to read session from database',
  'Failed to run background task:',
  'Failed to run onExistingUserSignUp after sign-up',
  'Failed to send the sign-up verification email',
  'INTERNAL_SERVER_ERROR',
  'Invalid password',
  'Password not found',
  'Reset Password: User not found',
  'User not found',
]);

/**
 * Sends the warnings and the errors of Better Auth to our logs, without what they may reveal
 * (ADR 0013, ADR 0032). Its `info` level writes the email of whoever signs up twice.
 */
export function betterAuthLogger(logger: Logger): NonNullable<BetterAuthOptions['logger']> {
  return {
    level: 'warn',
    log: (level, message: unknown, ...details: unknown[]) => {
      if (level !== 'warn' && level !== 'error') {
        return;
      }
      const errors = [message, ...details].filter((detail) => detail instanceof Error);
      const descriptions = errors.map((error) => describeError(error));
      const line = [
        FIXED_MESSAGES.has(message) ? String(message) : 'Unrecognised message, not logged',
        ...descriptions.map(({ summary }) => summary),
      ].join(' - ');
      if (level === 'warn') {
        logger.warn(line);
      } else {
        logger.error(line, descriptions[0]?.frames);
      }
    },
  };
}
