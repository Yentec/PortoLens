import { createHash } from 'node:crypto';

import type { DBAdapter } from 'better-auth/adapters';
import { beforeEach, describe, expect, it } from 'vitest';

import { hashSessionTokens } from './hash-session-tokens.js';

const RAW = 'raw-token';
const HASHED = createHash('sha256').update(RAW).digest('base64url');
const byToken = [{ field: 'token', value: RAW }];
const byHash = [{ field: 'token', value: HASHED }];

/** A row as the database holds it. */
const ROW = { id: '1', token: HASHED };

// The paths of Better Auth run on a real database in test/integration/sessions.int.spec.ts. These
// cover every operation, those that no path uses today included.
describe('hashSessionTokens', () => {
  let queries: [operation: string, query: unknown][];
  let adapter: DBAdapter;

  beforeEach(() => {
    queries = [];
    const answer =
      <T>(operation: string, result: T) =>
      (query: unknown) => {
        queries.push([operation, query]);
        return Promise.resolve(result);
      };
    const operations = {
      create: answer('create', ROW),
      findOne: answer('findOne', ROW),
      findMany: answer('findMany', [ROW]),
      count: answer('count', 1),
      update: answer('update', ROW),
      updateMany: answer('updateMany', 1),
      delete: answer('delete', undefined),
      deleteMany: answer('deleteMany', 1),
      consumeOne: answer('consumeOne', ROW),
      incrementOne: answer('incrementOne', ROW),
    };
    const fake = {
      id: 'fake',
      ...operations,
      transaction: (work: (tables: unknown) => Promise<unknown>) =>
        work({ id: 'fake', ...operations }),
    };
    adapter = hashSessionTokens(fake as unknown as DBAdapter);
  });

  it('writes the hash, and gives the raw token back to its creator', async () => {
    const created = await adapter.create({ model: 'session', data: { token: RAW, userId: 'u' } });

    expect(queries).toEqual([
      ['create', { model: 'session', data: { token: HASHED, userId: 'u' } }],
    ]);
    expect(created).toEqual({ id: '1', token: RAW });
  });

  it.each(['findOne', 'consumeOne'] as const)('looks up the hash with %s', async (operation) => {
    const row = await adapter[operation]({ model: 'session', where: byToken });

    expect(queries).toEqual([[operation, { model: 'session', where: byHash }]]);
    expect(row).toEqual({ id: '1', token: RAW });
  });

  it.each(['findMany', 'count', 'delete', 'deleteMany'] as const)(
    'looks up the hash with %s',
    async (operation) => {
      await adapter[operation]({ model: 'session', where: byToken });

      expect(queries).toEqual([[operation, { model: 'session', where: byHash }]]);
    },
  );

  it('looks up the hash to update or to increment', async () => {
    const update = { expiresAt: 'later' };
    expect(await adapter.update({ model: 'session', where: byToken, update })).toEqual({
      id: '1',
      token: RAW,
    });
    await adapter.updateMany({ model: 'session', where: byToken, update });
    const increment = { uses: 1 };
    await adapter.incrementOne({ model: 'session', where: byToken, increment });

    expect(queries).toEqual([
      ['update', { model: 'session', where: byHash, update }],
      ['updateMany', { model: 'session', where: byHash, update }],
      ['incrementOne', { model: 'session', where: byHash, increment }],
    ]);
  });

  it('hashes a token that replaces another one', async () => {
    const where = [{ field: 'id', value: '1' }];

    const row = await adapter.update({ model: 'session', where, update: { token: RAW } });

    expect(queries).toEqual([['update', { model: 'session', where, update: { token: HASHED } }]]);
    expect(row).toEqual({ id: '1', token: RAW });
  });

  it('hashes every token of a list', async () => {
    await adapter.findMany({
      model: 'session',
      where: [{ field: 'token', operator: 'in', value: [RAW] }],
    });

    expect(queries).toEqual([
      [
        'findMany',
        { model: 'session', where: [{ field: 'token', operator: 'in', value: [HASHED] }] },
      ],
    ]);
  });

  it('gives the hash, which opens nothing, for a session found another way', async () => {
    const where = [{ field: 'userId', value: 'u' }];

    expect(await adapter.findOne({ model: 'session', where })).toEqual(ROW);
    expect(await adapter.findMany({ model: 'session', where })).toEqual([ROW]);
  });

  it('hashes inside a transaction too', async () => {
    await adapter.transaction((tables) =>
      tables.create({ model: 'session', data: { token: RAW } }),
    );

    expect(queries).toEqual([['create', { model: 'session', data: { token: HASHED } }]]);
  });

  it('leaves the other tables alone', async () => {
    await adapter.findOne({ model: 'verification', where: byToken });
    await adapter.create({ model: 'verification', data: { token: RAW } });

    expect(queries).toEqual([
      ['findOne', { model: 'verification', where: byToken }],
      ['create', { model: 'verification', data: { token: RAW } }],
    ]);
  });
});
