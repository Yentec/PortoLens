import { Money } from '@portolens/primitives';
import { PrismaPg } from '@prisma/adapter-pg';
import { describe, expect, it } from 'vitest';

import { PrismaClient } from '../../../generated/prisma/client.js';
import { describeError, sqlStateOf, violatedIndexOf } from './describe-error.js';

/** The error thrown by `action`. */
async function errorOf(action: () => unknown): Promise<unknown> {
  try {
    await action();
  } catch (error) {
    return error;
  }
  throw new Error('Expected an error, but nothing was thrown.');
}

describe('describeError', () => {
  it('gives the class of the error and where it was thrown', async () => {
    const { summary, frames } = describeError(await errorOf(() => Money.of('1.234', 'EUR')));

    expect(summary).toBe('PrimitiveError (MONEY_SCALE_EXCEEDED)');
    expect(frames).toMatch(/^\s+at .*money/);
  });

  it('never gives the message of a Prisma validation error, which holds the query data', async () => {
    // Rejected before any connection: port 1 is never contacted.
    const prisma = new PrismaClient({
      adapter: new PrismaPg({ connectionString: 'postgresql://nobody@127.0.0.1:1/none' }),
    });
    const error = await errorOf(() =>
      // @ts-expect-error -- incomplete on purpose: Prisma must reject it.
      prisma.account.create({ data: { name: 'label-SENTINEL' } }),
    );

    // Guards the test itself: the day Prisma stops doing this, it proves nothing.
    expect((error as Error).stack).toContain('label-SENTINEL');

    const description = describeError(error);
    expect(description.summary).toBe('PrismaClientValidationError');
    expect(description.frames).toContain('    at ');
    expect(JSON.stringify(description)).not.toContain('SENTINEL');
  });

  it('never gives the message of JSON.parse, which quotes its input', async () => {
    const error = await errorOf(() => JSON.parse('{"a": SENTINEL') as unknown);

    expect((error as Error).stack).toContain('SENTINEL');
    expect(JSON.stringify(describeError(error))).not.toContain('SENTINEL');
  });

  it('gives the Prisma code and the SQLSTATE of the PostgreSQL error behind it', () => {
    const error = Object.assign(new Error('label-SENTINEL'), {
      code: 'P2010',
      meta: { driverAdapterError: { cause: { originalCode: '23505', detail: 'SENTINEL' } } },
    });

    expect(describeError(error).summary).toBe('Error (P2010, 23505)');
  });

  it('gives the SQLSTATE of an unwrapped driver error, as Prisma throws for a failed COMMIT', () => {
    // The shape of DriverAdapterError: the PostgreSQL error is a plain object in `cause`.
    const error = Object.assign(new Error('SENTINEL'), {
      cause: { originalCode: '23514', originalMessage: 'SENTINEL', kind: 'postgres' },
    });

    expect(describeError(error).summary).toBe('Error (23514)');
  });

  it('ignores a name and a code that hold free text', () => {
    const error = Object.assign(new TypeError('x'), { name: 'SENTINEL', code: 'a SENTINEL' });

    expect(describeError(error).summary).toBe('TypeError');
  });

  it('drops the lines of a message that look like stack frames', () => {
    const error = new Error('first line\n    at SENTINEL (SENTINEL.ts:1:2)');

    expect(describeError(error).frames).toContain('    at ');
    expect(describeError(error).frames).not.toContain('SENTINEL');
  });

  it('drops the original message from the stack when the message was replaced later', () => {
    const error = new Error('SENTINEL');
    // Reading the stack fixes its text: Vitest formats it on first access, Node.js at creation.
    expect(error.stack).toContain('SENTINEL');
    error.message = 'replaced';

    expect(describeError(error).frames).not.toContain('SENTINEL');
  });

  it('ignores the cause, whose message is as unsafe as the others', () => {
    const error = new Error('outer', { cause: new Error('cause-SENTINEL') });

    expect(JSON.stringify(describeError(error))).not.toContain('SENTINEL');
  });

  it('describes a thrown value by its type only', () => {
    expect(describeError('SENTINEL')).toEqual({
      summary: 'a thrown value of type string',
      frames: undefined,
    });
  });

  it('accepts an error without a stack', () => {
    const error = new Error('SENTINEL');
    delete error.stack;

    expect(describeError(error)).toEqual({ summary: 'Error', frames: undefined });
  });
});

describe('sqlStateOf', () => {
  it('finds the SQLSTATE of a failed query and of a failed COMMIT', () => {
    const cause = { originalCode: '25P02' };

    expect(sqlStateOf({ meta: { driverAdapterError: { cause } } })).toBe('25P02');
    expect(sqlStateOf({ cause })).toBe('25P02');
  });

  it('gives nothing for an error without one, or with free text in its place', () => {
    expect(sqlStateOf(new Error('x'))).toBeUndefined();
    expect(sqlStateOf({ cause: { originalCode: 'not a SQLSTATE' } })).toBeUndefined();
    expect(sqlStateOf(undefined)).toBeUndefined();
  });
});

describe('violatedIndexOf', () => {
  it('finds the unique index that a write violated', () => {
    const cause = { originalCode: '23505', constraint: { index: 'account_name_key' } };

    expect(violatedIndexOf({ meta: { driverAdapterError: { cause } } })).toBe('account_name_key');
  });

  it('gives nothing for another error', () => {
    expect(violatedIndexOf(new Error('x'))).toBeUndefined();
    expect(violatedIndexOf({ cause: { originalCode: '23503' } })).toBeUndefined();
    expect(violatedIndexOf(undefined)).toBeUndefined();
  });
});
