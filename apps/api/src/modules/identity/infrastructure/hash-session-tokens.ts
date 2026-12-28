import { createHash } from 'node:crypto';

import type { DBAdapter, DBTransactionAdapter, Where } from 'better-auth/adapters';

const SESSION = 'session';

/**
 * Stores session tokens as their SHA-256, although Better Auth stores and looks them up as they are
 * (ADR 0029): reading the table is not enough to act as someone. The token has about 190 random
 * bits, so a fast hash without a salt is enough.
 *
 * Better Auth keeps handling the raw token: a row looked up by its token comes back with it. A row
 * found another way comes back with the hash, which opens nothing.
 */
export function hashSessionTokens(adapter: DBAdapter): DBAdapter {
  return {
    ...withHashedTokens(adapter),
    transaction: (work) => adapter.transaction((tables) => work(withHashedTokens(tables))),
  };
}

/**
 * Every operation is listed, without spreading the adapter: a new one, after an upgrade of Better
 * Auth, does not compile until someone decides what it does with a token.
 */
function withHashedTokens(adapter: DBTransactionAdapter): DBTransactionAdapter {
  return {
    id: adapter.id,
    options: adapter.options,
    createSchema: adapter.createSchema,
    create: async (query) =>
      withRawToken(
        query.model,
        await adapter.create({ ...query, data: hashIn(query.model, query.data) }),
        tokenOf(query.data),
      ),
    findOne: async (query) =>
      withRawToken(query.model, await adapter.findOne(hashWhere(query)), tokenIn(query.where)),
    findMany: (query) => adapter.findMany(hashWhere(query)),
    count: (query) => adapter.count(hashWhere(query)),
    update: async (query) =>
      withRawToken(
        query.model,
        await adapter.update({ ...hashWhere(query), update: hashIn(query.model, query.update) }),
        tokenOf(query.update) ?? tokenIn(query.where),
      ),
    updateMany: (query) =>
      adapter.updateMany({ ...hashWhere(query), update: hashIn(query.model, query.update) }),
    delete: (query) => adapter.delete(hashWhere(query)),
    deleteMany: (query) => adapter.deleteMany(hashWhere(query)),
    consumeOne: async (query) =>
      withRawToken(query.model, await adapter.consumeOne(hashWhere(query)), tokenIn(query.where)),
    incrementOne: async (query) =>
      withRawToken(query.model, await adapter.incrementOne(hashWhere(query)), tokenIn(query.where)),
  };
}

function sha256(token: string): string {
  return createHash('sha256').update(token).digest('base64url');
}

function hashWhere<Q extends { model: string; where?: Where[] | undefined }>(query: Q): Q {
  if (query.model !== SESSION || query.where === undefined) {
    return query;
  }
  return { ...query, where: query.where.map(hashCondition) };
}

function hashCondition(condition: Where): Where {
  const { field, value } = condition;
  if (field !== 'token') {
    return condition;
  }
  if (Array.isArray(value)) {
    return { ...condition, value: value.map((token) => sha256(String(token))) };
  }
  return typeof value === 'string' ? { ...condition, value: sha256(value) } : condition;
}

/** The data to write, with its token hashed. */
function hashIn<T extends object>(model: string, data: T): T {
  const token = model === SESSION ? tokenOf(data) : undefined;
  return token === undefined ? data : { ...data, token: sha256(token) };
}

function tokenOf(data: object): string | undefined {
  return 'token' in data && typeof data.token === 'string' ? data.token : undefined;
}

function tokenIn(where: Where[]): string | undefined {
  const value = where.find(({ field }) => field === 'token')?.value;
  return typeof value === 'string' ? value : undefined;
}

function withRawToken<T>(model: string, row: T, token: string | undefined): T {
  return model === SESSION && row && token !== undefined ? { ...row, token } : row;
}
