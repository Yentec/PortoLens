import type { NestExpressApplication } from '@nestjs/platform-express';
import type { ChangeTransactionRequest, TransactionResponse } from '@portolens/contracts';
import type { Response } from 'supertest';
import { v7 as uuidv7 } from 'uuid';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { expectProblem } from '../support/expect-problem.js';
import { startTestApp } from '../support/test-app.js';
import { testConfig } from '../support/test-config.js';
import { eur, type Household, householdsOf, marketOf, transactionOf } from './support/household.js';
import type { WorkspaceOwner } from './support/signed-in-user.js';
import { useTestDatabase } from './support/test-database.js';
import { waitForLocks } from './support/wait-for-locks.js';

describe('changes of a transaction (ADR 0045)', () => {
  const database = useTestDatabase();
  let app: NestExpressApplication;
  let api: ReturnType<typeof householdsOf>;

  beforeAll(async () => {
    app = await startTestApp(testConfig({ DATABASE_URL: database.runtimeUrl }));
    api = householdsOf(app, database);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await app.close();
  });

  const change = (owner: WorkspaceOwner, id: string, body: object, version?: number) =>
    api.send(owner, 'put', `/transactions/${id}`, { body, version });

  const read = async (owner: WorkspaceOwner, id: string) =>
    transactionOf(await api.get(owner, `/operations/${id}`));

  /** What a client sends to leave a transaction as it is. */
  const requestOf = ({
    accountId,
    date,
    amount,
    label,
    note,
    isFixed,
    lines,
  }: TransactionResponse): ChangeTransactionRequest => ({
    accountId,
    date,
    amount: amount.amount,
    label,
    note,
    isFixed,
    lines: lines.map((line) => ({ ...line, amount: line.amount.amount })),
  });

  /** A transaction of 60 in three lines: groceries, their discount, and a present. */
  async function recordSplit(household: Household) {
    const { owner, expenses } = household;
    const body = {
      ...marketOf(household),
      amount: '-60',
      lines: [
        { categoryId: expenses.id, amount: '-45', note: 'Groceries' },
        { categoryId: expenses.id, amount: '5', note: 'Discount' },
        { categoryId: expenses.id, amount: '-20', note: 'Present' },
      ],
    };
    const transaction = transactionOf(await api.record(owner, body));
    const [groceries, discount, present] = requestOf(transaction).lines;
    if (groceries === undefined || discount === undefined || present === undefined) {
      throw new Error('Three lines were sent.');
    }
    return { transaction, groceries, discount, present };
  }

  it('changes everything at once, the balances of both accounts included', async () => {
    const household = await api.newHousehold();
    const { owner, account, income } = household;
    const savings = await api.openAccount(owner, 'SAVINGS');
    const before = transactionOf(await api.record(owner, marketOf(household)));
    const [line] = requestOf(before).lines;

    const response = await change(
      owner,
      before.id,
      {
        accountId: savings.id,
        date: '2026-11-05',
        amount: '12.5',
        label: ' Interests ',
        note: 'Of the year',
        isFixed: true,
        lines: [{ ...line, categoryId: income.id, amount: '12.50', note: 'Bank' }],
      },
      1,
    );

    expect(response.status).toBe(200);
    expect(response.headers).not.toHaveProperty('etag');
    const after = transactionOf(response);
    expect(after).toEqual({
      ...before,
      accountId: savings.id,
      date: '2026-11-05',
      amount: eur('12.50'),
      label: 'Interests',
      note: 'Of the year',
      isFixed: true,
      lines: [{ id: line?.id, categoryId: income.id, amount: eur('12.50'), note: 'Bank' }],
      version: 2,
    });
    expect(await read(owner, before.id)).toEqual(after);
    expect(await api.balanceOf(owner, account.id)).toBe('1000.00');
    expect(await api.balanceOf(owner, savings.id)).toBe('1012.50');
    expect((await api.eventsOf(owner, before.id)).slice(1)).toEqual([
      {
        actor_user_id: owner.id,
        action: 'operation.updated',
        entity_type: 'operation',
        before,
        after,
        request_id: response.headers['x-request-id'],
      },
    ]);
  });

  describe('lines', () => {
    it('keep their identifiers when others are moved, changed, added and removed', async () => {
      const household = await api.newHousehold();
      const { owner, income } = household;
      const { transaction, groceries, present } = await recordSplit(household);
      const added = { categoryId: income.id, amount: '2', note: null };

      const response = await change(
        owner,
        transaction.id,
        {
          ...requestOf(transaction),
          amount: '-68',
          lines: [present, added, { ...groceries, amount: '-50' }],
        },
        1,
      );

      const { lines } = transactionOf(response);
      const newId = lines[1]?.id;
      expect(lines).toEqual([
        { ...present, amount: eur('-20.00') },
        { ...added, id: newId, amount: eur('2.00') },
        { ...groceries, amount: eur('-50.00') },
      ]);
      expect(transaction.lines.map(({ id }) => id)).not.toContain(newId);
      expect((await read(owner, transaction.id)).lines).toEqual(lines);
    });

    it('may only change places', async () => {
      const household = await api.newHousehold();
      const { owner } = household;
      const { transaction, groceries, discount, present } = await recordSplit(household);
      const lines = [discount, groceries, present];

      const response = await change(owner, transaction.id, { ...requestOf(transaction), lines }, 1);

      expect(response.status).toBe(200);
      const saved = requestOf(await read(owner, transaction.id)).lines;
      expect(saved).toEqual(lines);
    });

    it('are those of the transaction: another one, or an unknown one, answers 404', async () => {
      const household = await api.newHousehold();
      const { owner } = household;
      const other = transactionOf(await api.record(owner, marketOf(household)));
      const transaction = transactionOf(await api.record(owner, marketOf(household)));
      const request = requestOf(transaction);
      const [line] = request.lines;

      for (const id of [other.lines[0]?.id, uuidv7()]) {
        const body = { ...request, label: 'Baker', lines: [{ ...line, id }] };
        expectProblem(await change(owner, transaction.id, body, 1), 404, 'NOT_FOUND');
      }

      expect(await read(owner, transaction.id)).toEqual(transaction);
      expect(await read(owner, other.id)).toEqual(other);
    });
  });

  describe('version', () => {
    it('answers 412 from a stale one, and changes nothing', async () => {
      const household = await api.newHousehold();
      const { owner } = household;
      const { id } = transactionOf(await api.record(owner, marketOf(household)));
      const request = requestOf(await read(owner, id));
      const current = transactionOf(await change(owner, id, { ...request, label: 'Baker' }, 1));

      const response = await change(owner, id, { ...request, label: 'Butcher' }, 1);

      expectProblem(response, 412, 'CONCURRENT_MODIFICATION');
      expect(await read(owner, id)).toEqual(current);
    });

    it('answers the same to a request sent again, which adds no line twice', async () => {
      const household = await api.newHousehold();
      const { owner, expenses } = household;
      const transaction = transactionOf(await api.record(owner, marketOf(household)));
      const request = requestOf(transaction);
      const added = { categoryId: expenses.id, amount: '-4.10', note: null };
      const body = { ...request, amount: '-50', lines: [...request.lines, added] };
      const first = await change(owner, transaction.id, body, 1);

      const second = await change(owner, transaction.id, body, 1);

      expect(first.status).toBe(200);
      expect(second.status).toBe(200);
      expect(second.body).toEqual(first.body);
      expect(transactionOf(second)).toMatchObject({ version: 2 });
      expect(await api.eventsOf(owner, transaction.id)).toHaveLength(2);
    });

    it('is needed', async () => {
      const household = await api.newHousehold();
      const transaction = transactionOf(await api.record(household.owner, marketOf(household)));

      const response = await change(household.owner, transaction.id, requestOf(transaction));

      expectProblem(response, 428, 'IF_MATCH_REQUIRED');
    });
  });

  describe('rules', () => {
    it('A5: lets an operation of an archived account be described again, not moved', async () => {
      const household = await api.newHousehold();
      const { owner, account, income } = household;
      const savings = await api.openAccount(owner, 'SAVINGS');
      const transaction = transactionOf(await api.record(owner, marketOf(household)));
      await api.archive(owner, `/accounts/${account.id}`);
      const request = requestOf(transaction);

      for (const movement of [{ date: '2026-10-04' }, { accountId: savings.id }]) {
        const response = await change(owner, transaction.id, { ...request, ...movement }, 1);
        expectProblem(response, 422, 'ACCOUNT_ARCHIVED');
      }

      const lines = request.lines.map((line) => ({ ...line, categoryId: income.id }));
      const described = await change(
        owner,
        transaction.id,
        { ...request, label: 'Baker', lines },
        1,
      );
      expect(described.status).toBe(200);
      expect(await api.balanceOf(owner, account.id)).toBe('954.10');
    });

    it('K3: lets a line keep its archived category, not another one take it', async () => {
      const household = await api.newHousehold();
      const { owner, expenses } = household;
      const transaction = transactionOf(await api.record(owner, marketOf(household)));
      await api.archive(owner, `/categories/${expenses.id}`);
      const request = requestOf(transaction);
      const kept = {
        ...request,
        amount: '-50',
        lines: request.lines.map((line) => ({ ...line, amount: '-50' })),
      };
      // In capitals, the same category: it does not get through.
      const added = { categoryId: expenses.id.toUpperCase(), amount: '-5', note: null };

      expect((await change(owner, transaction.id, kept, 1)).status).toBe(200);
      const body = { ...kept, amount: '-55', lines: [...kept.lines, added] };
      expectProblem(await change(owner, transaction.id, body, 2), 422, 'CATEGORY_ARCHIVED');
    });

    it('O7: refuses to change a voided operation, unless it is already so', async () => {
      const household = await api.newHousehold();
      const { owner } = household;
      const transaction = transactionOf(await api.record(owner, marketOf(household)));
      await database.asRuntime(owner, (client) =>
        client.query('UPDATE operation SET voided_at = now(), voided_by = $2 WHERE id = $1', [
          transaction.id,
          owner.id,
        ]),
      );
      const request = requestOf(transaction);

      const response = await change(owner, transaction.id, { ...request, label: 'Baker' }, 1);

      expectProblem(response, 422, 'OPERATION_VOIDED');
      expect((await change(owner, transaction.id, request, 1)).status).toBe(200);
    });

    it('O1: answers 404 for an opening, which is corrected through its account', async () => {
      const household = await api.newHousehold();
      const { owner, account } = household;
      const { rows } = await database.asRuntime(owner, (client) =>
        client.query<{ id: string }>('SELECT operation_id AS id FROM entry WHERE account_id = $1', [
          account.id,
        ]),
      );

      const response = await change(owner, rows[0]?.id ?? '', marketOf(household), 1);

      expectProblem(response, 404, 'NOT_FOUND');
      expect(await api.balanceOf(owner, account.id)).toBe('1000.00');
    });

    it('T1: answers 404 for an unknown transaction, and for the one of another workspace', async () => {
      const [household, other] = [await api.newHousehold(), await api.newHousehold()];
      const transaction = transactionOf(await api.record(household.owner, marketOf(household)));
      const request = { ...marketOf(other), label: 'Mine' };

      for (const id of [transaction.id, uuidv7()]) {
        expectProblem(await change(other.owner, id, request, 1), 404, 'NOT_FOUND');
      }
      expect(await read(household.owner, transaction.id)).toEqual(transaction);
    });
  });

  describe('with a change at the same time', () => {
    it('makes a second change wait, then answers 412', async () => {
      const household = await api.newHousehold();
      const { owner } = household;
      const transaction = transactionOf(await api.record(owner, marketOf(household)));
      const request = requestOf(transaction);
      const held = await api.holdBeforeCommit(() =>
        change(owner, transaction.id, { ...request, label: 'Baker' }, 1),
      );

      const second = change(owner, transaction.id, { ...request, label: 'Butcher' }, 1);
      await waitForLocks(database, 1);

      expect((await held.finish()).status).toBe(200);
      expectProblem(await second, 412, 'CONCURRENT_MODIFICATION');
    });

    /** Archives an account while a transaction moves from the first one to the second one. */
    async function moveDuringArchiving(archived: 'previous' | 'next'): Promise<Response> {
      const household = await api.newHousehold();
      const { owner, account } = household;
      const savings = await api.openAccount(owner, 'SAVINGS');
      const transaction = transactionOf(await api.record(owner, marketOf(household)));

      const pending = await database.asRuntime(owner, async (client) => {
        await client.query('UPDATE account SET archived_at = now() WHERE id = $1', [
          archived === 'previous' ? account.id : savings.id,
        ]);
        const body = { ...requestOf(transaction), accountId: savings.id };
        const sent = change(owner, transaction.id, body, 1);
        await waitForLocks(database, 1);
        // In an object: a promise returned as is would be waited for, with the change uncommitted.
        return { sent };
      });
      return pending.sent;
    }

    it.each(['previous', 'next'] as const)(
      'A5: waits for the archiving of the %s account, and is refused',
      async (archived) => {
        expectProblem(await moveDuringArchiving(archived), 422, 'ACCOUNT_ARCHIVED');
      },
    );

    it('lets two transactions cross between the same accounts', async () => {
      const household = await api.newHousehold();
      const { owner, account } = household;
      const savings = await api.openAccount(owner, 'SAVINGS');
      const there = transactionOf(await api.record(owner, marketOf(household)));
      const back = transactionOf(
        await api.record(owner, marketOf(household, { accountId: savings.id })),
      );
      const held = await api.holdBeforeCommit(() =>
        change(owner, there.id, { ...requestOf(there), accountId: savings.id }, 1),
      );

      const other = await change(owner, back.id, { ...requestOf(back), accountId: account.id }, 1);

      expect([other.status, (await held.finish()).status]).toEqual([200, 200]);
      expect(await api.balanceOf(owner, account.id)).toBe('954.10');
      expect(await api.balanceOf(owner, savings.id)).toBe('954.10');
    });
  });
});
