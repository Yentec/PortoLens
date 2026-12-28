import { describe, expect, it } from 'vitest';

import { isDatabaseOutage } from './database-outage.js';

/** A Prisma error, with the SQLSTATE of the PostgreSQL error behind it, if any. */
function prismaError(code: string, originalCode?: string): Error {
  const meta = { driverAdapterError: { cause: { originalCode } } };
  return Object.assign(new Error('message'), { code, meta });
}

// The errors of a real connection are checked in test/authentication.api.spec.ts.
describe('isDatabaseOutage', () => {
  it.each([
    ['an unreachable server', prismaError('P1001')],
    ['no connection left in the pool', prismaError('P2024')],
    ['a server that stops', prismaError('P2010', '57P01')],
    ['a server that starts', prismaError('P2039', '57P03')],
    ['a server without a free slot', prismaError('P2039', '53300')],
    ['a lost connection', new Error('Connection terminated unexpectedly')],
    ['an outage behind another error', new Error('wrapper', { cause: prismaError('P1001') })],
  ])('recognises %s', (_case, error) => {
    expect(isDatabaseOutage(error)).toBe(true);
  });

  it.each([
    ['a unique constraint', prismaError('P2002', '23505')],
    ['a missing privilege', prismaError('P2039', '42501')],
    ['a transaction used after its end', prismaError('P2028')],
    ['any other error', new Error('Connection of ideas')],
    ['something that is not an error', 'P1001'],
  ])('does not take %s for an outage', (_case, error) => {
    expect(isDatabaseOutage(error)).toBe(false);
  });

  it('stops on causes that loop', () => {
    const error = new Error('loop');
    error.cause = error;

    expect(isDatabaseOutage(error)).toBe(false);
  });
});
