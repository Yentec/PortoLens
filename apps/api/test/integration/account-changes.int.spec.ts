import type { NestExpressApplication } from '@nestjs/platform-express';
import {
  type AccountResponse,
  accountResponseSchema,
  accountsResponseSchema,
  type OpeningRequest,
} from '@portolens/contracts';
import type { Response } from 'supertest';
import { v4 as uuidv4, v7 as uuidv7 } from 'uuid';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { expectProblem } from '../support/expect-problem.js';
import { fromWebApp } from '../support/from-web-app.js';
import { startTestApp } from '../support/test-app.js';
import { testConfig } from '../support/test-config.js';
import { adjustAccount, insertAdjustment } from './support/adjust-account.js';
import { signInNewOwner, type WorkspaceOwner } from './support/signed-in-user.js';
import { useTestDatabase } from './support/test-database.js';
import { waitForLocks } from './support/wait-for-locks.js';

type Change = (owner: WorkspaceOwner, id: string, version?: number) => Promise<Response>;

describe('changes of an account (ADR 0041)', () => {
  const database = useTestDatabase();
  let app: NestExpressApplication;

  beforeAll(async () => {
    app = await startTestApp(testConfig({ DATABASE_URL: database.runtimeUrl }));
  });

  afterAll(async () => {
    await app.close();
  });

  const newOwner = () => signInNewOwner(app, database);

  async function send(
    { cookie, workspaceId }: WorkspaceOwner,
    method: 'post' | 'put',
    path: string,
    { body, version }: { readonly body?: object; readonly version?: number | undefined },
  ): Promise<Response> {
    const url = `/api/v1/workspaces/${workspaceId}/accounts${path}`;
    const request = fromWebApp(app)[method](url).set('Cookie', cookie);
    if (method === 'post') {
      request.set('Idempotency-Key', `"${uuidv4()}"`);
    }
    if (version !== undefined) {
      request.set('If-Match', `"${version}"`);
    }
    return request.send(body);
  }

  const accountOf = (response: Response): AccountResponse =>
    accountResponseSchema.strict().parse(response.body);

  const create = async (owner: WorkspaceOwner, name = 'Checking') =>
    accountOf(
      await send(owner, 'post', '', {
        body: { name, kind: 'CHECKING', opening: { date: '2026-09-01', balance: '-12.50' } },
      }),
    );

  const rename = (owner: WorkspaceOwner, id: string, name: string, version?: number) =>
    send(owner, 'put', `/${id}`, { body: { name }, version });

  const correct = (owner: WorkspaceOwner, id: string, body: OpeningRequest, version?: number) =>
    send(owner, 'put', `/${id}/opening`, { body, version });

  const archive: Change = (owner, id, version) =>
    send(owner, 'post', `/${id}/archive`, { version });

  const unarchive: Change = (owner, id, version) =>
    send(owner, 'post', `/${id}/unarchive`, { version });

  async function read(
    { cookie, workspaceId }: WorkspaceOwner,
    id: string,
  ): Promise<AccountResponse | undefined> {
    const response = await fromWebApp(app)
      .get(`/api/v1/workspaces/${workspaceId}/accounts`)
      .set('Cookie', cookie);
    return accountsResponseSchema.parse(response.body).items.find((item) => item.id === id);
  }

  /** The events of an account after its creation, the oldest first. */
  async function eventsOf({ workspaceId }: WorkspaceOwner, id: string): Promise<unknown[]> {
    const { rows } = await database.asRuntime({ workspaceId }, (client) =>
      client.query(
        'SELECT action, before, after FROM audit_event WHERE entity_id = $1 ORDER BY id',
        [id],
      ),
    );
    return rows.slice(1) as unknown[];
  }

  /** An account as its audit events hold it: the balance is computed, so it is not there. */
  function snapshotOf({ balance, ...account }: AccountResponse): object {
    expect(balance).toBeDefined();
    return account;
  }

  describe('name', () => {
    it('changes, and leaves an audit event with the account before and after', async () => {
      const owner = await newOwner();
      const before = await create(owner);

      const response = await rename(owner, before.id, ' Joint account ', 1);

      expect(response.status).toBe(200);
      const after = { ...before, name: 'Joint account', version: 2 };
      expect(accountOf(response)).toEqual(after);
      expect(await read(owner, before.id)).toEqual(after);
      expect(await eventsOf(owner, before.id)).toEqual([
        { action: 'account.updated', before: snapshotOf(before), after: snapshotOf(after) },
      ]);
    });

    it('A1: changes alone, without the kind nor the currency', async () => {
      const owner = await newOwner();
      const account = await create(owner);

      const response = await send(owner, 'put', `/${account.id}`, {
        body: { name: 'Savings', kind: 'SAVINGS' },
        version: 1,
      });

      expectProblem(response, 400, 'VALIDATION_FAILED');
      expect(await read(owner, account.id)).toEqual(account);
    });

    it('K1: refuses the name of another account, archived or not', async () => {
      const owner = await newOwner();
      const account = await create(owner);
      await create(owner, 'Savings');
      await archive(owner, (await create(owner, 'Old account')).id, 1);

      const taken = await rename(owner, account.id, 'SAVINGS', 1);
      const takenByArchived = await rename(owner, account.id, 'old account', 1);

      expectProblem(taken, 409, 'ACCOUNT_NAME_TAKEN');
      expectProblem(takenByArchived, 409, 'ARCHIVED_ACCOUNT_NAME_TAKEN');
      expect(await read(owner, account.id)).toEqual(account);
    });

    it('K1: refuses a name that a simultaneous request is taking', async () => {
      const owner = await newOwner();
      const { id } = await create(owner);

      const pending = await database.asRuntime(owner, async (client) => {
        await client.query(
          `INSERT INTO account
             (id, workspace_id, name, kind, currency, tracking_start_date, updated_at)
           VALUES ($1, $2, 'Savings', 'SAVINGS', 'EUR', '2026-09-01', now())`,
          [uuidv7(), owner.workspaceId],
        );
        const sent = rename(owner, id, 'savings', 1);
        await waitForLocks(database, 1);
        // In an object: a promise returned as is would be waited for, with the name still held.
        return { sent };
      });

      expectProblem(await pending.sent, 409, 'ACCOUNT_NAME_TAKEN');
    });

    it('K1: may be the same in another case', async () => {
      const owner = await newOwner();
      const { id } = await create(owner);

      expect(accountOf(await rename(owner, id, 'CHECKING', 1))).toMatchObject({
        name: 'CHECKING',
        version: 2,
      });
    });

    it('K1: is free again once an archived account is renamed, still archived', async () => {
      const owner = await newOwner();
      const { id } = await create(owner);
      const { archivedAt } = accountOf(await archive(owner, id, 1));

      const renamed = accountOf(await rename(owner, id, 'Old account', 2));

      expect(archivedAt).not.toBeNull();
      expect(renamed).toMatchObject({ name: 'Old account', archivedAt, version: 3 });
      expect((await create(owner)).name).toBe('Checking');
    });
  });

  describe('opening', () => {
    const eur = (amount: string) => ({ amount, currency: 'EUR' });

    it('changes, with the balance and an audit event', async () => {
      const owner = await newOwner();
      const { id, kind } = await create(owner);
      await adjustAccount(database, owner, { id, kind }, { date: '2026-10-01', amount: '100.75' });
      const before = await read(owner, id);

      const response = await correct(owner, id, { date: '2026-08-15', balance: '40.1' }, 1);

      expect(response.status).toBe(200);
      const after = accountOf(response);
      expect(after).toEqual({
        ...before,
        opening: { date: '2026-08-15', balance: eur('40.10') },
        balance: eur('140.85'),
        version: 2,
      });
      expect(await read(owner, id)).toEqual(after);
      const { opening } = before ?? {};
      expect(await eventsOf(owner, id)).toEqual([
        {
          action: 'account.opening_changed',
          before: { ...snapshotOf(after), opening, version: 1 },
          after: snapshotOf(after),
        },
      ]);
    });

    it('A2: is still one operation, dated the day when the tracking starts', async () => {
      const owner = await newOwner();
      const { id } = await create(owner);

      await correct(owner, id, { date: '2026-11-20', balance: '0' }, 1);

      const { rows } = await database.asRuntime(owner, (client) =>
        client.query(
          `SELECT to_char(account.tracking_start_date, 'YYYY-MM-DD') AS tracking,
                  to_char(entry.date, 'YYYY-MM-DD') AS opening, operation.version
             FROM account
             JOIN entry ON entry.account_id = account.id
             JOIN operation ON operation.id = entry.operation_id
            WHERE account.id = $1`,
          [id],
        ),
      );
      expect(rows).toEqual([{ tracking: '2026-11-20', opening: '2026-11-20', version: 2 }]);
    });

    it('A4: comes no later than another entry, unless its operation is voided', async () => {
      const owner = await newOwner();
      const account = await create(owner);
      const { id } = account;
      const amount = '10';
      await adjustAccount(database, owner, account, { date: '2026-09-05', amount, isVoided: true });
      await adjustAccount(database, owner, account, { date: '2026-10-02', amount });
      await adjustAccount(database, owner, account, { date: '2026-10-01', amount });

      const late = await correct(owner, id, { date: '2026-10-02', balance: '0' }, 1);
      expectProblem(late, 422, 'OPENING_AFTER_FIRST_ENTRY');
      expect(await read(owner, id)).toMatchObject({ opening: account.opening, version: 1 });

      const sameDay = await correct(owner, id, { date: '2026-10-01', balance: '0' }, 1);
      expect(sameDay.status).toBe(200);
      expect(accountOf(sameDay)).toMatchObject({ balance: eur('20.00'), version: 2 });
    });

    it('A4: does not pass an entry that arrives at the same time', async () => {
      const owner = await newOwner();
      const account = await create(owner);

      const pending = await database.asRuntime(owner, async (client) => {
        await insertAdjustment(client, owner, account, { date: '2026-10-01', amount: '10' });
        // Not visible yet: without its lock, the request would find no other entry.
        const sent = correct(owner, account.id, { date: '2026-11-01', balance: '0' }, 1);
        await waitForLocks(database, 1);
        // In an object: a promise returned as is would be waited for, with the entry uncommitted.
        return { sent };
      });

      expectProblem(await pending.sent, 422, 'OPENING_AFTER_FIRST_ENTRY');
      expect(await read(owner, account.id)).toMatchObject({ opening: account.opening });
    });

    it('A5: changes only once an archived account is restored', async () => {
      const owner = await newOwner();
      const { id } = await create(owner);
      const archived = accountOf(await archive(owner, id, 1));
      const opening = { date: '2026-08-15', balance: '40' };

      expectProblem(await correct(owner, id, opening, 2), 422, 'ACCOUNT_ARCHIVED');
      expect(await read(owner, id)).toEqual(archived);

      await unarchive(owner, id, 2);
      expect(accountOf(await correct(owner, id, opening, 3))).toMatchObject({ version: 4 });
    });

    it('O6: is not in the future', async () => {
      const owner = await newOwner();
      const { id } = await create(owner);

      const response = await correct(owner, id, { date: '9999-12-31', balance: '0' }, 1);

      expectProblem(response, 422, 'DATE_IN_FUTURE');
    });
  });

  it('archives an account that is not at zero, then restores it, with its balance', async () => {
    const owner = await newOwner();
    const { id, kind } = await create(owner);
    await adjustAccount(database, owner, { id, kind }, { date: '2026-10-01', amount: '100.75' });
    const created = await read(owner, id);
    const start = Date.now();

    const first = await archive(owner, id, 1);

    expect(first.status).toBe(200);
    expect(first.headers).toHaveProperty('etag', '"2"');
    const archived = accountOf(first);
    expect(archived).toEqual({ ...created, archivedAt: archived.archivedAt, version: 2 });
    expect(archived.balance).toEqual({ amount: '88.25', currency: 'EUR' });
    expect(Date.parse(archived.archivedAt ?? '')).toBeGreaterThanOrEqual(start);
    expect(Date.parse(archived.archivedAt ?? '')).toBeLessThanOrEqual(Date.now());
    expect(await read(owner, id)).toEqual(archived);

    const second = await unarchive(owner, id, 2);

    expect(second.status).toBe(200);
    expect(second.headers).toHaveProperty('etag', '"3"');
    const restored = accountOf(second);
    expect(restored).toEqual({ ...created, version: 3 });
    expect(await read(owner, id)).toEqual(restored);
    expect(await eventsOf(owner, id)).toMatchObject([
      { action: 'account.archived', before: { version: 1 }, after: snapshotOf(archived) },
      {
        action: 'account.unarchived',
        before: snapshotOf(archived),
        after: snapshotOf(restored),
      },
    ]);
  });

  describe.each<[string, Change]>([
    ['a change of name', (owner, id, version) => rename(owner, id, 'Joint account', version)],
    [
      'a correction of the opening',
      (owner, id, version) => correct(owner, id, { date: '2026-08-15', balance: '40' }, version),
    ],
    ['an archiving', archive],
    ['a restoration', unarchive],
  ])('%s', (label, apply) => {
    /** An account at version 2, not in the state that `apply` gives. */
    async function changeable(owner: WorkspaceOwner): Promise<AccountResponse> {
      const { id } = await create(owner);
      return accountOf(
        label === 'a restoration'
          ? await archive(owner, id, 1)
          : await rename(owner, id, 'Main account', 1),
      );
    }

    it('answers 412 from a stale version, and changes nothing', async () => {
      const owner = await newOwner();
      const account = await changeable(owner);

      expectProblem(await apply(owner, account.id, 1), 412, 'CONCURRENT_MODIFICATION');

      expect(await read(owner, account.id)).toEqual(account);
      expect(await eventsOf(owner, account.id)).toHaveLength(1);
    });

    it('answers the account as it is when it is already made', async () => {
      const owner = await newOwner();
      const { id } = await changeable(owner);
      const made = accountOf(await apply(owner, id, 2));

      // As a client whose first answer was lost: with the version that it had.
      const again = await apply(owner, id, 2);

      expect(again.status).toBe(200);
      expect(accountOf(again)).toEqual(made);
      expect(made.version).toBe(3);
      expect(await eventsOf(owner, id)).toHaveLength(2);
    });

    it('needs the version', async () => {
      const owner = await newOwner();
      const { id } = await changeable(owner);

      expectProblem(await apply(owner, id), 428, 'IF_MATCH_REQUIRED');
    });

    it('T1: answers 404 for an unknown account, and for the one of another workspace', async () => {
      const [owner, other] = [await newOwner(), await newOwner()];
      const account = await changeable(owner);

      expectProblem(await apply(other, account.id, 2), 404, 'NOT_FOUND');
      expectProblem(await apply(other, uuidv7(), 1), 404, 'NOT_FOUND');
      expect(await read(owner, account.id)).toEqual(account);
    });
  });

  it('makes one of two simultaneous changes, and refuses the other', async () => {
    const owner = await newOwner();
    const { id } = await create(owner);

    const pending = await database.asRuntime(owner, async (client) => {
      await client.query('SELECT 1 FROM account WHERE id = $1 FOR UPDATE', [id]);
      const sent = [rename(owner, id, 'First', 1), rename(owner, id, 'Second', 1)];
      await waitForLocks(database, 2);
      // In an object: a promise returned as is would be waited for, with the account still held.
      return { sent: Promise.all(sent) };
    });

    const statuses = (await pending.sent).map(({ status }) => status);
    expect(statuses.toSorted((a, b) => a - b)).toEqual([200, 412]);
    expect(await read(owner, id)).toMatchObject({ version: 2 });
  });
});
