import type { NestExpressApplication } from '@nestjs/platform-express';
import { v4 as uuidv4, v7 as uuidv7 } from 'uuid';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { Clock } from '../../src/modules/platform/application/clock.js';
import { expectProblem } from '../support/expect-problem.js';
import { startTestApp } from '../support/test-app.js';
import { testConfig } from '../support/test-config.js';
import { householdsOf, marketOf, transactionOf } from './support/household.js';
import { useTestDatabase } from './support/test-database.js';
import { waitForLocks } from './support/wait-for-locks.js';

describe('voiding of an operation (ADR 0045)', () => {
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

  /** A household that has spent 45.90. */
  async function recordMarket() {
    const household = await api.newHousehold();
    const { owner, account } = household;
    const transaction = transactionOf(await api.record(owner, marketOf(household)));
    return { household, owner, account, transaction };
  }

  it('takes the operation out of the balance, and leaves it in the history', async () => {
    const { owner, account, transaction } = await recordMarket();
    vi.spyOn(app.get(Clock), 'now').mockReturnValue(new Date('2026-12-29T10:15:00.123Z'));

    const response = await api.voidOperation(owner, transaction.id, 1);

    expect(response.status).toBe(200);
    expect(response.headers).toHaveProperty('etag', '"2"');
    const voided = transactionOf(response);
    expect(voided).toEqual({ ...transaction, voidedAt: '2026-12-29T10:15:00.123Z', version: 2 });
    expect((await api.get(owner, `/operations/${transaction.id}`)).body).toEqual(voided);
    expect(await api.balanceOf(owner, account.id)).toBe('1000.00');
    expect((await api.eventsOf(owner, transaction.id)).slice(1)).toEqual([
      {
        actor_user_id: owner.id,
        action: 'operation.voided',
        entity_type: 'operation',
        before: transaction,
        after: voided,
        request_id: response.headers['x-request-id'],
      },
    ]);
    const { rows } = await database.asRuntime(owner, (client) =>
      client.query('SELECT voided_by FROM operation WHERE id = $1', [transaction.id]),
    );
    expect(rows).toEqual([{ voided_by: owner.id }]);
  });

  it('answers the same when it is already made, whatever the version', async () => {
    const { owner, transaction } = await recordMarket();
    const key = uuidv4();
    const first = await api.voidOperation(owner, transaction.id, 1, key);

    const replayed = await api.voidOperation(owner, transaction.id, 1, key);
    const again = await api.voidOperation(owner, transaction.id, 1);

    expect([replayed.status, again.status]).toEqual([200, 200]);
    expect(replayed.body).toEqual(first.body);
    expect(again.body).toEqual(first.body);
    expect(await api.eventsOf(owner, transaction.id)).toHaveLength(2);
  });

  it('needs the current version', async () => {
    const { household, owner, account, transaction } = await recordMarket();
    const { lines } = transaction;
    const body = {
      ...marketOf(household, { label: 'Baker' }),
      lines: lines.map((line) => ({ ...line, amount: line.amount.amount })),
    };
    const path = `/transactions/${transaction.id}`;
    expect((await api.send(owner, 'put', path, { body, version: 1 })).status).toBe(200);

    expectProblem(await api.voidOperation(owner, transaction.id), 428, 'IF_MATCH_REQUIRED');
    expectProblem(
      await api.voidOperation(owner, transaction.id, 1),
      412,
      'CONCURRENT_MODIFICATION',
    );
    expect(await api.balanceOf(owner, account.id)).toBe('954.10');
  });

  it('O4: is refused for the opening of an account', async () => {
    const { owner, account } = await api.newHousehold();
    const id = await api.openingIdOf(owner, account.id);

    for (const version of [1, 7]) {
      expectProblem(await api.voidOperation(owner, id, version), 422, 'OPENING_NOT_VOIDABLE');
    }
    expect(await api.balanceOf(owner, account.id)).toBe('1000.00');
  });

  it('A5: is refused on an archived account, until it is restored', async () => {
    const { owner, account, transaction } = await recordMarket();
    await api.archive(owner, `/accounts/${account.id}`);

    expectProblem(await api.voidOperation(owner, transaction.id, 1), 422, 'ACCOUNT_ARCHIVED');
    expect(await api.balanceOf(owner, account.id)).toBe('954.10');

    await api.send(owner, 'post', `/accounts/${account.id}/unarchive`, { version: 2 });
    expect((await api.voidOperation(owner, transaction.id, 1)).status).toBe(200);
  });

  it('A4: lets the account open after the operation', async () => {
    const { owner, account, transaction } = await recordMarket();
    const openLater = () =>
      api.send(owner, 'put', `/accounts/${account.id}/opening`, {
        body: { date: '2026-11-01', balance: '500' },
        version: 1,
      });
    expectProblem(await openLater(), 422, 'OPENING_AFTER_FIRST_ENTRY');

    await api.voidOperation(owner, transaction.id, 1);

    expect((await openLater()).status).toBe(200);
    expect(await api.balanceOf(owner, account.id)).toBe('500.00');
  });

  it('T1: answers 404 for an unknown operation, and for the one of another workspace', async () => {
    const { owner, account, transaction } = await recordMarket();
    const other = await api.newHousehold();

    for (const id of [transaction.id, uuidv7()]) {
      expectProblem(await api.voidOperation(other.owner, id, 1), 404, 'NOT_FOUND');
    }
    expect(await api.balanceOf(owner, account.id)).toBe('954.10');
  });

  describe('with a change at the same time', () => {
    it('A5: waits for the archiving of the account, and is refused', async () => {
      const { owner, account, transaction } = await recordMarket();

      const pending = await database.asRuntime(owner, async (client) => {
        await client.query('UPDATE account SET archived_at = now() WHERE id = $1', [account.id]);
        const sent = api.voidOperation(owner, transaction.id, 1);
        await waitForLocks(database, 1);
        // In an object: a promise returned as is would be waited for, with the change uncommitted.
        return { sent };
      });

      expectProblem(await pending.sent, 422, 'ACCOUNT_ARCHIVED');
    });

    it('O7: makes a correction wait, then answers 412', async () => {
      const { household, owner, transaction } = await recordMarket();
      const held = await api.holdBeforeCommit(() => api.voidOperation(owner, transaction.id, 1));

      const correction = api.send(owner, 'put', `/transactions/${transaction.id}`, {
        body: marketOf(household, { label: 'Baker' }),
        version: 1,
      });
      await waitForLocks(database, 1);

      expect((await held.finish()).status).toBe(200);
      expectProblem(await correction, 412, 'CONCURRENT_MODIFICATION');
    });
  });
});
