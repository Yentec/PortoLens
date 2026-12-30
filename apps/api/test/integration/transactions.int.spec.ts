import { Logger } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import {
  type AccountKind,
  type AccountResponse,
  accountResponseSchema,
  accountsResponseSchema,
  categoriesResponseSchema,
  type CategoryResponse,
  operationResponseSchema,
  type TransactionRequest,
  type TransactionResponse,
  transactionResponseSchema,
} from '@portolens/contracts';
import type { Response } from 'supertest';
import { v4 as uuidv4, v7 as uuidv7 } from 'uuid';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { AuditLog } from '../../src/modules/platform/application/audit-log.js';
import { Clock } from '../../src/modules/platform/application/clock.js';
import { expectProblem } from '../support/expect-problem.js';
import { fromWebApp } from '../support/from-web-app.js';
import { startTestApp } from '../support/test-app.js';
import { testConfig } from '../support/test-config.js';
import { signInNewOwner, type WorkspaceOwner } from './support/signed-in-user.js';
import { useTestDatabase } from './support/test-database.js';
import { waitForLocks } from './support/wait-for-locks.js';

/** An owner with a checking account opened at 1,000 on 2026-09-01, and their two first categories. */
interface Household {
  readonly owner: WorkspaceOwner;
  readonly account: AccountResponse;
  readonly expenses: CategoryResponse;
  readonly income: CategoryResponse;
}

const eur = (amount: string) => ({ amount, currency: 'EUR' });

describe('transactions (ADR 0045)', () => {
  const database = useTestDatabase();
  let app: NestExpressApplication;

  beforeAll(async () => {
    app = await startTestApp(testConfig({ DATABASE_URL: database.runtimeUrl }));
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await app.close();
  });

  const get = ({ cookie, workspaceId }: WorkspaceOwner, path: string) =>
    fromWebApp(app).get(`/api/v1/workspaces/${workspaceId}${path}`).set('Cookie', cookie);

  /** Sent at once: a request of supertest leaves only when something waits for it. */
  async function send(
    { cookie, workspaceId }: WorkspaceOwner,
    method: 'post' | 'put',
    path: string,
    options: { readonly body?: object; readonly version?: number; readonly key?: string },
  ): Promise<Response> {
    const url = `/api/v1/workspaces/${workspaceId}${path}`;
    const request = fromWebApp(app)[method](url).set('Cookie', cookie);
    if (method === 'post') {
      request.set('Idempotency-Key', `"${options.key ?? uuidv4()}"`);
    }
    if (options.version !== undefined) {
      request.set('If-Match', `"${options.version}"`);
    }
    return request.send(options.body);
  }

  async function openAccount(
    owner: WorkspaceOwner,
    kind: AccountKind = 'CHECKING',
  ): Promise<AccountResponse> {
    const body = { name: kind, kind, opening: { date: '2026-09-01', balance: '1000' } };
    return accountResponseSchema.parse((await send(owner, 'post', '/accounts', { body })).body);
  }

  async function newHousehold(): Promise<Household> {
    const owner = await signInNewOwner(app, database);
    const account = await openAccount(owner);
    const { items } = categoriesResponseSchema.parse((await get(owner, '/categories')).body);
    const [expenses, income] = items;
    if (expenses?.kind !== 'EXPENSE' || income?.kind !== 'INCOME') {
      throw new Error('The default categories have changed.');
    }
    return { owner, account, expenses, income };
  }

  const marketOf = (
    { account, expenses }: Household,
    change: Partial<TransactionRequest> = {},
  ): TransactionRequest => ({
    accountId: account.id,
    date: '2026-10-03',
    amount: '-45.90',
    label: 'Market',
    note: null,
    isFixed: false,
    lines: [{ categoryId: expenses.id, amount: '-45.90', note: null }],
    ...change,
  });

  const record = (owner: WorkspaceOwner, body: object, key?: string) =>
    send(owner, 'post', '/transactions', key === undefined ? { body } : { body, key });

  const transactionOf = (response: Response): TransactionResponse =>
    transactionResponseSchema.strict().parse(response.body);

  const archive = (owner: WorkspaceOwner, path: string) =>
    send(owner, 'post', `${path}/archive`, { version: 1 });

  async function balanceOf(owner: WorkspaceOwner, accountId: string): Promise<string | undefined> {
    const { items } = accountsResponseSchema.parse((await get(owner, '/accounts')).body);
    return items.find(({ id }) => id === accountId)?.balance.amount;
  }

  /** The operations of a workspace, besides the openings. */
  async function countOperations(owner: WorkspaceOwner): Promise<number | undefined> {
    const { rows } = await database.asRuntime(owner, (client) =>
      client.query<{ count: number }>(
        `SELECT count(*)::int AS count FROM operation WHERE type <> 'OPENING'`,
      ),
    );
    return rows[0]?.count;
  }

  describe('creation', () => {
    it('answers the transaction, and moves the balance of its account', async () => {
      const household = await newHousehold();
      const { owner, account, expenses, income } = household;

      const response = await record(
        owner,
        marketOf(household, {
          amount: '-40.1',
          label: ' Market ',
          note: 'With Sam',
          isFixed: true,
          lines: [
            { categoryId: expenses.id, amount: '-45.10', note: null },
            { categoryId: income.id, amount: '2', note: ' ' },
            { categoryId: expenses.id, amount: '3', note: 'Discount' },
          ],
        }),
      );

      expect(response.status).toBe(201);
      expect(response.headers).toHaveProperty('etag', '"1"');
      const transaction = transactionOf(response);
      const [first, second, third] = transaction.lines;
      expect(transaction).toEqual({
        id: transaction.id,
        type: 'TRANSACTION',
        accountId: account.id,
        date: '2026-10-03',
        amount: eur('-40.10'),
        label: 'Market',
        note: 'With Sam',
        isFixed: true,
        lines: [
          { id: first?.id, categoryId: expenses.id, amount: eur('-45.10'), note: null },
          { id: second?.id, categoryId: income.id, amount: eur('2.00'), note: null },
          { id: third?.id, categoryId: expenses.id, amount: eur('3.00'), note: 'Discount' },
        ],
        voidedAt: null,
        version: 1,
      });
      expect(new Set([transaction.id, first?.id, second?.id, third?.id]).size).toBe(4);
      expect(await balanceOf(owner, account.id)).toBe('959.90');

      const read = await get(owner, `/operations/${transaction.id}`);
      expect(read.status).toBe(200);
      expect(read.headers).toHaveProperty('etag', '"1"');
      expect(read.body).toEqual(transaction);
    });

    it('leaves one audit event, with the transaction and its lines', async () => {
      const household = await newHousehold();
      const { owner } = household;

      const response = await record(owner, marketOf(household));

      const transaction = transactionOf(response);
      const { rows } = await database.asRuntime(owner, (client) =>
        client.query(
          `SELECT actor_user_id, action, entity_type, before, after, request_id
             FROM audit_event WHERE entity_id = $1`,
          [transaction.id],
        ),
      );
      expect(rows).toEqual([
        {
          actor_user_id: owner.id,
          action: 'operation.created',
          entity_type: 'operation',
          before: null,
          after: transaction,
          request_id: response.headers['x-request-id'],
        },
      ]);
    });

    it('saves the transaction and its event together, or nothing', async () => {
      const household = await newHousehold();
      const { owner, account } = household;
      const failure = vi.spyOn(app.get(AuditLog), 'record');
      failure.mockRejectedValueOnce(new Error('No event today.'));
      const errors = vi.spyOn(Logger.prototype, 'error').mockReturnValue(undefined);

      expectProblem(await record(owner, marketOf(household)), 500, 'INTERNAL_ERROR');

      expect(await countOperations(owner)).toBe(0);
      expect(await balanceOf(owner, account.id)).toBe('1000.00');
      // The failure above, and nothing else.
      expect(errors).toHaveBeenCalledOnce();
    });

    it('creates nothing more when it is sent again, and gives the same answer', async () => {
      const household = await newHousehold();
      const { owner, account } = household;
      const key = uuidv4();
      const first = await record(owner, marketOf(household), key);

      const second = await record(owner, marketOf(household), key);

      expect(second.status).toBe(201);
      expect(second.body).toEqual(first.body);
      expect(await countOperations(owner)).toBe(1);
      expect(await balanceOf(owner, account.id)).toBe('954.10');
    });
  });

  describe('rules', () => {
    /** Refused, and nothing is written. */
    async function expectRefused(
      { owner }: Household,
      body: TransactionRequest,
      status: number,
      code: Parameters<typeof expectProblem>[2],
    ): Promise<void> {
      const response = await record(owner, body);

      expectProblem(response, status, code);
      expect(await countOperations(owner)).toBe(0);
    }

    it('A3: refuses an investment account', async () => {
      const household = await newHousehold();
      const { id } = await openAccount(household.owner, 'INVESTMENT');

      await expectRefused(
        household,
        marketOf(household, { accountId: id }),
        422,
        'TRANSACTION_ON_INVESTMENT_ACCOUNT',
      );
    });

    it('A4: refuses a date before the opening of the account, not the day itself', async () => {
      const household = await newHousehold();
      const { owner } = household;

      await expectRefused(
        household,
        marketOf(household, { date: '2026-08-31' }),
        422,
        'DATE_BEFORE_OPENING',
      );
      expect((await record(owner, marketOf(household, { date: '2026-09-01' }))).status).toBe(201);
    });

    it('A5: refuses an archived account', async () => {
      const household = await newHousehold();
      await archive(household.owner, `/accounts/${household.account.id}`);

      await expectRefused(household, marketOf(household), 422, 'ACCOUNT_ARCHIVED');
    });

    it('K3: refuses an archived category', async () => {
      const household = await newHousehold();
      await archive(household.owner, `/categories/${household.expenses.id}`);

      await expectRefused(household, marketOf(household), 422, 'CATEGORY_ARCHIVED');
    });

    it('M1: refuses a line of zero, and names it', async () => {
      const household = await newHousehold();
      const { lines } = marketOf(household);
      const zero = { categoryId: household.expenses.id, amount: '0', note: null };

      const response = await record(
        household.owner,
        marketOf(household, { lines: [...lines, zero] }),
      );

      expectProblem(response, 400, 'VALIDATION_FAILED');
      expect(response.body).toMatchObject({ errors: [{ path: ['lines', 1, 'amount'] }] });
    });

    it('O2: refuses lines that do not add up to the amount', async () => {
      const household = await newHousehold();

      await expectRefused(
        household,
        marketOf(household, { amount: '-45.91' }),
        422,
        'LINES_NOT_BALANCED',
      );
    });

    it('O6: refuses tomorrow, in the time zone of the workspace', async () => {
      const household = await newHousehold();
      // Already December 31 in Paris.
      vi.spyOn(app.get(Clock), 'now').mockImplementation(() => new Date('2026-12-30T23:30:00Z'));

      await expectRefused(
        household,
        marketOf(household, { date: '2027-01-01' }),
        422,
        'DATE_IN_FUTURE',
      );
      const today = marketOf(household, { date: '2026-12-31' });
      expect((await record(household.owner, today)).status).toBe(201);
    });

    it('T1: answers 404 for an account or a category of another workspace, or unknown', async () => {
      const [household, other] = [await newHousehold(), await newHousehold()];
      const lines = (...ids: string[]) =>
        ids.map((categoryId) => ({ categoryId, amount: '-10', note: null }));

      for (const accountId of [other.account.id, uuidv7()]) {
        await expectRefused(household, marketOf(household, { accountId }), 404, 'NOT_FOUND');
      }
      for (const id of [other.expenses.id, uuidv7()]) {
        // Beside a known one, twice: one missing is enough.
        const known = household.expenses.id;
        const body = marketOf(household, { amount: '-30', lines: lines(known, known, id) });
        await expectRefused(household, body, 404, 'NOT_FOUND');
      }
    });
  });

  describe('reading', () => {
    it('gives the opening of an account, without a version', async () => {
      const { owner, account } = await newHousehold();
      const { rows } = await database.asRuntime(owner, (client) =>
        client.query<{ id: string }>('SELECT operation_id AS id FROM entry WHERE account_id = $1', [
          account.id,
        ]),
      );
      const id = rows[0]?.id;

      const response = await get(owner, `/operations/${id}`);

      expect(response.status).toBe(200);
      expect(response.headers).not.toHaveProperty('etag');
      expect(response.body).toEqual({
        id,
        type: 'OPENING',
        accountId: account.id,
        date: '2026-09-01',
        amount: eur('1000.00'),
      });
      expect(operationResponseSchema.safeParse(response.body).success).toBe(true);
    });

    it('T1: answers 404 for the operation of another workspace, or an unknown one', async () => {
      const [household, other] = [await newHousehold(), await newHousehold()];
      const { id } = transactionOf(await record(household.owner, marketOf(household)));

      expectProblem(await get(other.owner, `/operations/${id}`), 404, 'NOT_FOUND');
      expectProblem(await get(household.owner, `/operations/${uuidv7()}`), 404, 'NOT_FOUND');
      expectProblem(await get(household.owner, '/operations/market'), 404, 'NOT_FOUND');
    });
  });

  describe('with a change at the same time', () => {
    /** Sends a transaction while a change made by the test is not committed yet. */
    async function recordDuring(household: Household, sql: string, id: string): Promise<Response> {
      const pending = await database.asRuntime(household.owner, async (client) => {
        await client.query(sql, [id]);
        const sent = record(household.owner, marketOf(household));
        await waitForLocks(database, 1);
        // In an object: a promise returned as is would be waited for, with the change uncommitted.
        return { sent };
      });
      return pending.sent;
    }

    it('A5: waits for the archiving of its account, and is refused', async () => {
      const household = await newHousehold();

      const response = await recordDuring(
        household,
        'UPDATE account SET archived_at = now() WHERE id = $1',
        household.account.id,
      );

      expectProblem(response, 422, 'ACCOUNT_ARCHIVED');
    });

    it('K3: waits for the archiving of its category, and is refused', async () => {
      const household = await newHousehold();

      const response = await recordDuring(
        household,
        'UPDATE category SET archived_at = now() WHERE id = $1',
        household.expenses.id,
      );

      expectProblem(response, 422, 'CATEGORY_ARCHIVED');
    });

    /** Sends a transaction, and holds it once it is written, just before it is committed. */
    async function recordAndHold(household: Household): Promise<{
      readonly finish: () => Promise<Response>;
    }> {
      const audit = app.get(AuditLog);
      const write = audit.record.bind(audit);
      const written = Promise.withResolvers<undefined>();
      const released = Promise.withResolvers<undefined>();
      vi.spyOn(audit, 'record').mockImplementationOnce(async (entry) => {
        written.resolve(undefined);
        await released.promise;
        await write(entry);
      });
      const sent = record(household.owner, marketOf(household));
      await written.promise;
      return {
        finish: () => {
          released.resolve(undefined);
          return sent;
        },
      };
    }

    it('lets another transaction on the same account and category go first', async () => {
      const household = await newHousehold();
      const { owner, account } = household;
      const held = await recordAndHold(household);

      const other = await record(owner, marketOf(household));
      const first = await held.finish();

      expect([other.status, first.status]).toEqual([201, 201]);
      expect(await balanceOf(owner, account.id)).toBe('908.20');
    });

    it('A4: makes a later opening of its account wait, then refuses it', async () => {
      const household = await newHousehold();
      const { owner, account } = household;
      const held = await recordAndHold(household);

      const opening = send(owner, 'put', `/accounts/${account.id}/opening`, {
        body: { date: '2026-11-01', balance: '0' },
        version: 1,
      });
      await waitForLocks(database, 1);

      expect((await held.finish()).status).toBe(201);
      expectProblem(await opening, 422, 'OPENING_AFTER_FIRST_ENTRY');
    });

    it('K2: makes another kind of its category wait, then refuses it', async () => {
      const household = await newHousehold();
      const { owner, expenses } = household;
      const held = await recordAndHold(household);

      const change = send(owner, 'put', `/categories/${expenses.id}`, {
        body: { name: expenses.name, kind: 'INCOME' },
        version: 1,
      });
      await waitForLocks(database, 1);

      expect((await held.finish()).status).toBe(201);
      expectProblem(await change, 422, 'CATEGORY_KIND_LOCKED');
      const { items } = categoriesResponseSchema.parse((await get(owner, '/categories')).body);
      expect(items).toContainEqual(expenses);
    });
  });
});
