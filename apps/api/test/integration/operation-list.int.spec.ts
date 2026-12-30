import type { NestExpressApplication } from '@nestjs/platform-express';
import {
  type OperationResponse,
  type OperationsResponse,
  operationsResponseSchema,
} from '@portolens/contracts';
import { v7 as uuidv7 } from 'uuid';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { expectProblem } from '../support/expect-problem.js';
import { startTestApp } from '../support/test-app.js';
import { testConfig } from '../support/test-config.js';
import { type Household, householdsOf, marketOf, transactionOf } from './support/household.js';
import type { WorkspaceOwner } from './support/signed-in-user.js';
import { useTestDatabase } from './support/test-database.js';

describe('list of the operations (ADR 0046)', () => {
  const database = useTestDatabase();
  let app: NestExpressApplication;
  let api: ReturnType<typeof householdsOf>;

  beforeAll(async () => {
    app = await startTestApp(testConfig({ DATABASE_URL: database.runtimeUrl }));
    api = householdsOf(app, database);
  });

  afterAll(async () => {
    await app.close();
  });

  const request = (owner: WorkspaceOwner, query: Record<string, string>) =>
    api.get(owner, `/operations?${new URLSearchParams(query).toString()}`);

  async function list(
    owner: WorkspaceOwner,
    query: Record<string, string> = {},
  ): Promise<OperationsResponse> {
    const response = await request(owner, query);
    expect(response.status).toBe(200);
    return operationsResponseSchema.strict().parse(response.body);
  }

  /** Follows the cursors from `cursor`, or from the beginning, to the end of the list. */
  async function walk(
    owner: WorkspaceOwner,
    query: Record<string, string>,
    cursor: string | null = null,
  ): Promise<OperationResponse[]> {
    const items: OperationResponse[] = [];
    let next = cursor;
    do {
      const page = await list(owner, { ...query, ...(next !== null && { cursor: next }) });
      items.push(...page.items);
      // A page that gives its own cursor again would never end.
      expect(items.length).toBeLessThan(20);
      next = page.nextCursor;
    } while (next !== null);
    return items;
  }

  /** One expense for each label, in the order in which they are given. */
  async function recordAll(
    household: Household,
    expenses: readonly [label: string, date: string][],
  ) {
    const ids: string[] = [];
    for (const [label, date] of expenses) {
      const body = marketOf(household, { label, date });
      ids.push(transactionOf(await api.record(household.owner, body)).id);
    }
    return ids;
  }

  const namesOf = (operations: readonly OperationResponse[]) =>
    operations.map((operation) => (operation.type === 'OPENING' ? 'an opening' : operation.label));

  it('gives whole operations, the most recent first', async () => {
    const household = await api.newHousehold();
    const { owner, account } = household;
    const [, market] = await recordAll(household, [
      ['Doctor', '2026-10-01'],
      ['Market', '2026-10-03'],
      ['Baker', '2026-10-01'],
    ]);

    const { items, nextCursor } = await list(owner);

    // On the same day, the last one that was recorded comes first.
    expect(namesOf(items)).toEqual(['Market', 'Baker', 'Doctor', 'an opening']);
    expect(nextCursor).toBeNull();
    for (const id of [market, await api.openingIdOf(owner, account.id)]) {
      const response = await api.get(owner, `/operations/${id}`);
      expect(items.find((item) => item.id === id)).toEqual(response.body);
    }
  });

  it('puts the opening of an account below the operations of its day, even older ones', async () => {
    const household = await api.newHousehold();
    const { owner } = household;
    const { lines, ...market } = marketOf(household, { date: '2026-09-01' });
    const { id, lines: saved } = transactionOf(await api.record(owner, { ...market, lines }));
    const savings = await api.openAccount(owner, 'SAVINGS');
    const moved = await api.send(owner, 'put', `/transactions/${id}`, {
      body: {
        ...market,
        accountId: savings.id,
        lines: lines.map((line, index) => ({ ...line, id: saved[index]?.id })),
      },
      version: 1,
    });
    expect(moved.status).toBe(200);
    expect(id < (await api.openingIdOf(owner, savings.id))).toBe(true);

    expect(namesOf((await list(owner, { accountId: savings.id })).items)).toEqual([
      'Market',
      'an opening',
    ]);
    // The cursor of an operation leads to the openings of its day.
    expect(namesOf(await walk(owner, { limit: '1' }))).toEqual([
      'Market',
      'an opening',
      'an opening',
    ]);
  });

  describe('page by page', () => {
    const EXPENSES: [string, string][] = [
      ['A', '2026-10-02'],
      ['B', '2026-10-02'],
      ['C', '2026-10-01'],
      ['D', '2026-10-02'],
      ['E', '2026-09-01'],
      ['F', '2026-10-02'],
      ['G', '2026-10-03'],
    ];

    it.each(['1', '2', '3', '7', '8'])('gives every operation once, by %s', async (limit) => {
      const household = await api.newHousehold();
      await recordAll(household, EXPENSES);

      const { items, nextCursor } = await list(household.owner, { limit });

      const all = ['G', 'F', 'D', 'B', 'A', 'C', 'E', 'an opening'];
      expect(namesOf(items)).toEqual(all.slice(0, Number(limit)));
      expect(nextCursor === null).toBe(limit === '8');
      expect(namesOf(await walk(household.owner, { limit }))).toEqual(all);
    });

    it('neither repeats nor forgets one when an operation is added in the meantime', async () => {
      const household = await api.newHousehold();
      await recordAll(household, EXPENSES);
      const { items, nextCursor } = await list(household.owner, { limit: '3' });

      await recordAll(household, [
        ['Above', '2026-10-02'],
        ['Below', '2026-10-01'],
      ]);

      expect(namesOf(items)).toEqual(['G', 'F', 'D']);
      expect(namesOf(await walk(household.owner, { limit: '3' }, nextCursor))).toEqual([
        'B',
        'A',
        'Below',
        'C',
        'E',
        'an opening',
      ]);
    });
  });

  describe('with a filter', () => {
    /** Two accounts and two categories: Market is split in both of them. */
    async function recordMonth() {
      const household = await api.newHousehold();
      const { owner, account, expenses, income } = household;
      const savings = await api.openAccount(owner, 'SAVINGS');
      const line = (categoryId: string, amount: string) => ({ categoryId, amount, note: null });
      await recordAll(household, [['Baker', '2026-10-01']]);
      await api.record(
        owner,
        marketOf(household, {
          lines: [
            line(expenses.id, '-50'),
            line(income.id, '2'),
            line(expenses.id, '-1.90'),
            line(income.id, '4'),
          ],
        }),
      );
      await api.record(
        owner,
        marketOf(household, {
          accountId: savings.id,
          date: '2026-10-05',
          label: 'Interest',
          amount: '3',
          lines: [line(income.id, '3')],
        }),
      );
      return { owner, account, savings, expenses, income };
    }

    it('keeps the operations of an account, or of a category, once each and whole', async () => {
      const { owner, account, savings, expenses, income } = await recordMonth();
      const namesWith = async (query: Record<string, string>) =>
        namesOf((await list(owner, query)).items);

      expect(await namesWith({ accountId: account.id })).toEqual(['Market', 'Baker', 'an opening']);
      expect(await namesWith({ accountId: savings.id })).toEqual(['Interest', 'an opening']);
      expect(await namesWith({ categoryId: expenses.id })).toEqual(['Market', 'Baker']);
      expect(await namesWith({ categoryId: income.id })).toEqual(['Interest', 'Market']);
      expect(await namesWith({ categoryId: income.id, accountId: account.id })).toEqual(['Market']);
      const [market] = (await list(owner, { categoryId: income.id, to: '2026-10-03' })).items;
      expect(market).toHaveProperty('lines.length', 4);
      expect(namesOf(await walk(owner, { categoryId: income.id, limit: '1' }))).toEqual([
        'Interest',
        'Market',
      ]);
    });

    it('keeps the days of a period, the first and the last included', async () => {
      const { owner } = await recordMonth();
      const namesWith = async (query: Record<string, string>) =>
        namesOf((await list(owner, query)).items);

      expect(await namesWith({ from: '2026-10-03' })).toEqual(['Interest', 'Market']);
      expect(await namesWith({ from: '2026-10-01', to: '2026-10-03' })).toEqual([
        'Market',
        'Baker',
      ]);
      expect(await namesWith({ to: '2026-09-01' })).toEqual(['an opening', 'an opening']);
    });

    it('shows the voided operations among the others only when they are asked for', async () => {
      const household = await api.newHousehold();
      const { owner } = household;
      const [, baker = ''] = await recordAll(household, [
        ['Doctor', '2026-10-01'],
        ['Baker', '2026-10-02'],
        ['Market', '2026-10-03'],
      ]);
      const voided: unknown = (await api.voidOperation(owner, baker, 1)).body;

      expect(namesOf(await walk(owner, { limit: '1' }))).toEqual([
        'Market',
        'Doctor',
        'an opening',
      ]);
      const { items } = await list(owner, { voided: 'true' });
      expect(namesOf(items)).toEqual(['Market', 'Baker', 'Doctor', 'an opening']);
      expect(items[1]).toEqual(voided);
    });

    it('is empty for an account or a category that does not exist', async () => {
      const { owner } = await recordMonth();

      for (const filter of ['accountId', 'categoryId']) {
        expect(await list(owner, { [filter]: uuidv7() })).toEqual({ items: [], nextCursor: null });
      }
    });
  });

  it.each([
    ['cursor', { cursor: 'abc' }],
    ['to', { from: '2026-10-02', to: '2026-10-01' }],
    ['limit', { limit: '101' }],
    ['type', { type: 'OPENING' }],
  ])('answers 400 to a wrong %s', async (parameter, query) => {
    const { owner } = await api.newHousehold();

    const response = await request(owner, query);

    expectProblem(response, 400, 'VALIDATION_FAILED');
    expect(response.body).toHaveProperty('errors.0.path', [parameter]);
  });

  it('T1: never gives an operation of another workspace', async () => {
    const household = await api.newHousehold();
    await recordAll(household, [
      ['Baker', '2026-10-01'],
      ['Market', '2026-10-03'],
    ]);
    const { nextCursor } = await list(household.owner, { limit: '1' });
    const other = await api.newHousehold();

    expect(namesOf((await list(other.owner)).items)).toEqual(['an opening']);
    expect((await list(other.owner, { accountId: household.account.id })).items).toEqual([]);
    expect((await list(other.owner, { categoryId: household.expenses.id })).items).toEqual([]);
    const [opening] = await walk(other.owner, {}, nextCursor);
    expect(opening).toHaveProperty('accountId', other.account.id);
  });
});
