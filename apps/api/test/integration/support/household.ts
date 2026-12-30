import type { NestExpressApplication } from '@nestjs/platform-express';
import {
  type AccountKind,
  type AccountResponse,
  accountResponseSchema,
  accountsResponseSchema,
  categoriesResponseSchema,
  type CategoryResponse,
  type TransactionRequest,
  type TransactionResponse,
  transactionResponseSchema,
} from '@portolens/contracts';
import type { Response } from 'supertest';
import { v4 as uuidv4 } from 'uuid';
import { vi } from 'vitest';

import { AuditLog } from '../../../src/modules/platform/application/audit-log.js';
import { fromWebApp } from '../../support/from-web-app.js';
import { signInNewOwner, type WorkspaceOwner } from './signed-in-user.js';
import type { TestDatabase } from './test-database.js';

/** An owner with a checking account opened at 1,000 on 2026-09-01, and their two first categories. */
export interface Household {
  readonly owner: WorkspaceOwner;
  readonly account: AccountResponse;
  readonly expenses: CategoryResponse;
  readonly income: CategoryResponse;
}

interface WriteOptions {
  readonly body?: object;
  /** Sent in `If-Match`. */
  readonly version?: number | undefined;
  readonly idempotencyKey?: string;
}

/** What an owner does with their workspace, through the API. */
export function householdsOf(app: NestExpressApplication, database: TestDatabase) {
  const get = ({ cookie, workspaceId }: WorkspaceOwner, path: string) =>
    fromWebApp(app).get(`/api/v1/workspaces/${workspaceId}${path}`).set('Cookie', cookie);

  /** Sent at once: a request of supertest leaves only when something waits for it. */
  async function send(
    { cookie, workspaceId }: WorkspaceOwner,
    method: 'post' | 'put',
    path: string,
    { body, version, idempotencyKey = uuidv4() }: WriteOptions,
  ): Promise<Response> {
    const url = `/api/v1/workspaces/${workspaceId}${path}`;
    const request = fromWebApp(app)[method](url).set('Cookie', cookie);
    if (method === 'post') {
      request.set('Idempotency-Key', `"${idempotencyKey}"`);
    }
    if (version !== undefined) {
      request.set('If-Match', `"${version}"`);
    }
    return request.send(body);
  }

  async function openAccount(owner: WorkspaceOwner, kind: AccountKind): Promise<AccountResponse> {
    const body = { name: kind, kind, opening: { date: '2026-09-01', balance: '1000' } };
    return accountResponseSchema.parse((await send(owner, 'post', '/accounts', { body })).body);
  }

  async function newHousehold(): Promise<Household> {
    const owner = await signInNewOwner(app, database);
    const account = await openAccount(owner, 'CHECKING');
    const { items } = categoriesResponseSchema.parse((await get(owner, '/categories')).body);
    const [expenses, income] = items;
    if (expenses?.kind !== 'EXPENSE' || income?.kind !== 'INCOME') {
      throw new Error('The default categories have changed.');
    }
    return { owner, account, expenses, income };
  }

  const record = (owner: WorkspaceOwner, body: object, idempotencyKey?: string) =>
    send(owner, 'post', '/transactions', {
      body,
      ...(idempotencyKey !== undefined && { idempotencyKey }),
    });

  /** Archives an account or a category that has never changed. */
  const archive = (owner: WorkspaceOwner, path: string) =>
    send(owner, 'post', `${path}/archive`, { version: 1 });

  const voidOperation = (owner: WorkspaceOwner, id: string, version?: number, key?: string) =>
    send(owner, 'post', `/operations/${id}/void`, {
      version,
      ...(key !== undefined && { idempotencyKey: key }),
    });

  /** The opening of an account, among the operations. */
  async function openingIdOf(owner: WorkspaceOwner, accountId: string): Promise<string> {
    const { rows } = await database.asRuntime(owner, (client) =>
      client.query<{ id: string }>(
        `SELECT operation_id AS id FROM entry WHERE account_id = $1 AND operation_type = 'OPENING'`,
        [accountId],
      ),
    );
    const [opening] = rows;
    if (opening === undefined) {
      throw new Error('This account has no opening.');
    }
    return opening.id;
  }

  async function balanceOf(owner: WorkspaceOwner, accountId: string): Promise<string | undefined> {
    const { items } = accountsResponseSchema.parse((await get(owner, '/accounts')).body);
    return items.find(({ id }) => id === accountId)?.balance.amount;
  }

  /** The audit events of an entity, the oldest first. */
  async function eventsOf(owner: WorkspaceOwner, entityId: string): Promise<unknown[]> {
    const { rows } = await database.asRuntime(owner, (client) =>
      client.query(
        `SELECT actor_user_id, action, entity_type, before, after, request_id
           FROM audit_event WHERE entity_id = $1 ORDER BY id`,
        [entityId],
      ),
    );
    return rows as unknown[];
  }

  /**
   * Sends a request that writes, and holds it once it has written, just before it is committed. The spy of
   * the audit log is removed by `vi.restoreAllMocks()`.
   */
  async function holdBeforeCommit(
    request: () => Promise<Response>,
  ): Promise<{ readonly finish: () => Promise<Response> }> {
    const audit = app.get(AuditLog);
    const write = audit.record.bind(audit);
    const written = Promise.withResolvers<undefined>();
    const released = Promise.withResolvers<undefined>();
    vi.spyOn(audit, 'record').mockImplementationOnce(async (entry) => {
      written.resolve(undefined);
      await released.promise;
      await write(entry);
    });
    const sent = request();
    await written.promise;
    return {
      finish: () => {
        released.resolve(undefined);
        return sent;
      },
    };
  }

  return {
    get,
    send,
    openAccount,
    newHousehold,
    record,
    archive,
    voidOperation,
    openingIdOf,
    balanceOf,
    eventsOf,
    holdBeforeCommit,
  };
}

/** An expense of 45.90 on 2026-10-03, in one line. */
export function marketOf(
  { account, expenses }: Household,
  change: Partial<TransactionRequest> = {},
): TransactionRequest {
  return {
    accountId: account.id,
    date: '2026-10-03',
    amount: '-45.90',
    label: 'Market',
    note: null,
    isFixed: false,
    lines: [{ categoryId: expenses.id, amount: '-45.90', note: null }],
    ...change,
  };
}

export function transactionOf(response: Response): TransactionResponse {
  return transactionResponseSchema.strict().parse(response.body);
}

export const eur = (amount: string) => ({ amount, currency: 'EUR' });
