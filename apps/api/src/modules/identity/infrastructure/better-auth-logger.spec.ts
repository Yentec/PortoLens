import { Logger } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { betterAuthLogger } from './better-auth-logger.js';

describe('betterAuthLogger', () => {
  let lines: [level: string, line: unknown, stack?: unknown][];
  const log = betterAuthLogger(new Logger('BetterAuth')).log;

  beforeEach(() => {
    lines = [];
    vi.spyOn(Logger.prototype, 'warn').mockImplementation((line: unknown) => {
      lines.push(['warn', line]);
    });
    vi.spyOn(Logger.prototype, 'error').mockImplementation((line: unknown, stack: unknown) => {
      lines.push(['error', line, stack]);
    });
  });

  it('logs the known fixed messages', () => {
    log?.('warn', 'Invalid password');

    expect(lines).toEqual([['warn', 'Invalid password']]);
  });

  it('describes an error without its message', () => {
    log?.('error', 'Failed to create user', new RangeError('SENTINEL@example.test exists'));

    expect(lines).toHaveLength(1);
    expect(lines[0]?.slice(0, 2)).toEqual(['error', 'Failed to create user - RangeError']);
    expect(lines[0]?.[2]).toMatch(/^\s+at /);
    expect(JSON.stringify(lines)).not.toContain('SENTINEL');
  });

  it.each<[string, unknown, unknown[]]>([
    ['a text that holds a value', 'Invalid callbackURL: https://SENTINEL', []],
    ['details that are not errors', 'Provider SENTINEL', [{ email: 'SENTINEL' }, 'SENTINEL']],
    ['an error in place of the message', new TypeError('SENTINEL'), []],
  ])('never repeats %s', (_case, message, details) => {
    log?.('error', message as string, ...details);

    expect(lines[0]?.[1]).toMatch(/^Unrecognised message, not logged( - TypeError)?$/);
    expect(JSON.stringify(lines)).not.toContain('SENTINEL');
  });

  it('drops the lower levels: `info` holds the email of whoever signs up twice', () => {
    log?.('info', 'Invalid password');
    log?.('debug', 'Invalid password');

    expect(lines).toEqual([]);
  });
});
