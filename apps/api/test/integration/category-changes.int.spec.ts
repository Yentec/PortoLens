import type { NestExpressApplication } from '@nestjs/platform-express';
import {
  type CategoryRequest,
  type CategoryResponse,
  categoryResponseSchema,
} from '@portolens/contracts';
import type { PoolClient } from 'pg';
import type { Response } from 'supertest';
import { v4 as uuidv4, v7 as uuidv7 } from 'uuid';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { expectProblem } from '../support/expect-problem.js';
import { fromWebApp } from '../support/from-web-app.js';
import { startTestApp } from '../support/test-app.js';
import { testConfig } from '../support/test-config.js';
import { insertEntry, insertLine, insertOperation } from './support/ledger-fixtures.js';
import { signInNewOwner, type WorkspaceOwner } from './support/signed-in-user.js';
import { useTestDatabase } from './support/test-database.js';
import { waitForLocks } from './support/wait-for-locks.js';

type Change = (owner: WorkspaceOwner, id: string, version?: number) => Promise<Response>;

describe('changes of a category (ADR 0040)', () => {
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
    const url = `/api/v1/workspaces/${workspaceId}/categories${path}`;
    const request = fromWebApp(app)[method](url).set('Cookie', cookie);
    if (method === 'post') {
      request.set('Idempotency-Key', `"${uuidv4()}"`);
    }
    if (version !== undefined) {
      request.set('If-Match', `"${version}"`);
    }
    return request.send(body);
  }

  const categoryOf = (response: Response): CategoryResponse =>
    categoryResponseSchema.strict().parse(response.body);

  const create = async (owner: WorkspaceOwner, name = 'Groceries') =>
    categoryOf(await send(owner, 'post', '', { body: { name, kind: 'EXPENSE' } }));

  const change = (owner: WorkspaceOwner, id: string, body: CategoryRequest, version?: number) =>
    send(owner, 'put', `/${id}`, { body, version });

  const archive: Change = (owner, id, version) =>
    send(owner, 'post', `/${id}/archive`, { version });

  const unarchive: Change = (owner, id, version) =>
    send(owner, 'post', `/${id}/unarchive`, { version });

  async function read({ cookie, workspaceId }: WorkspaceOwner, id: string): Promise<unknown> {
    const response = await fromWebApp(app)
      .get(`/api/v1/workspaces/${workspaceId}/categories`)
      .set('Cookie', cookie);
    return (response.body as { items: { id: string }[] }).items.find((item) => item.id === id);
  }

  /** The events of a category after its creation, the oldest first. */
  async function eventsOf({ workspaceId }: WorkspaceOwner, id: string): Promise<unknown[]> {
    const { rows } = await database.asRuntime({ workspaceId }, (client) =>
      client.query(
        'SELECT action, before, after FROM audit_event WHERE entity_id = $1 ORDER BY id',
        [id],
      ),
    );
    return rows.slice(1) as unknown[];
  }

  describe('name and kind', () => {
    it('changes both, and leaves an audit event with the category before and after', async () => {
      const owner = await newOwner();
      const before = await create(owner);

      const response = await change(owner, before.id, { name: ' Salary ', kind: 'INCOME' }, 1);

      expect(response.status).toBe(200);
      const after = { ...before, name: 'Salary', kind: 'INCOME', version: 2 };
      expect(categoryOf(response)).toEqual(after);
      expect(await read(owner, before.id)).toEqual(after);
      expect(await eventsOf(owner, before.id)).toEqual([
        { action: 'category.updated', before, after },
      ]);
    });

    it('K1: refuses the name of another category, archived or not', async () => {
      const owner = await newOwner();
      const category = await create(owner);
      const archived = await create(owner, 'Tobacco');
      await archive(owner, archived.id, 1);

      const taken = await change(owner, category.id, { name: 'INCOME', kind: 'EXPENSE' }, 1);
      const takenByArchived = await change(
        owner,
        category.id,
        { name: 'tobacco', kind: 'EXPENSE' },
        1,
      );

      expectProblem(taken, 409, 'CATEGORY_NAME_TAKEN');
      expectProblem(takenByArchived, 409, 'ARCHIVED_CATEGORY_NAME_TAKEN');
      expect(await read(owner, category.id)).toEqual(category);
    });

    it('K1: refuses a name that a simultaneous request is taking', async () => {
      const owner = await newOwner();
      const { workspaceId } = owner;
      const category = await create(owner);

      const pending = await database.asRuntime({ workspaceId }, async (client) => {
        await client.query(
          `INSERT INTO category (id, workspace_id, name, kind, updated_at)
           VALUES ($1, $2, 'Food', 'EXPENSE', now())`,
          [uuidv7(), workspaceId],
        );
        const sent = change(owner, category.id, { name: 'food', kind: 'EXPENSE' }, 1);
        await waitForLocks(database, 1);
        // In an object: a promise returned as is would be waited for, with the name still held.
        return { sent };
      });

      expectProblem(await pending.sent, 409, 'CATEGORY_NAME_TAKEN');
    });

    it('K1: lets a category write its own name in another case', async () => {
      const owner = await newOwner();
      const { id } = await create(owner);

      const response = await change(owner, id, { name: 'GROCERIES', kind: 'EXPENSE' }, 1);

      expect(categoryOf(response)).toMatchObject({ name: 'GROCERIES', version: 2 });
    });

    it('K1: frees the name of an archived category that is renamed, still archived', async () => {
      const owner = await newOwner();
      const { id } = await create(owner);
      const { archivedAt } = categoryOf(await archive(owner, id, 1));

      const renamed = await change(owner, id, { name: 'Old groceries', kind: 'EXPENSE' }, 2);

      expect(categoryOf(renamed)).toMatchObject({ name: 'Old groceries', archivedAt, version: 3 });
      expect((await create(owner)).name).toBe('Groceries');
    });
  });

  describe('kind of a used category', () => {
    it.each([
      ['a line', false],
      ['a line of a voided operation', true],
    ])('K2: no longer changes once it has %s', async (_label, isVoided) => {
      const owner = await newOwner();
      const category = await create(owner);
      await database.asOwner(owner, (client) => use(client, owner, category.id, isVoided));

      const response = await change(owner, category.id, { name: 'Salary', kind: 'INCOME' }, 1);

      expectProblem(response, 422, 'CATEGORY_KIND_LOCKED');
      expect(await read(owner, category.id)).toEqual(category);
      expect(await eventsOf(owner, category.id)).toEqual([]);
    });

    it('K2: does not change when a line arrives at the same time', async () => {
      const owner = await newOwner();
      const { id } = await create(owner);

      const pending = await database.asOwner(owner, async (client) => {
        await use(client, owner, id, false);
        // Not visible yet: without its lock, the request would find the category unused.
        const sent = change(owner, id, { name: 'Groceries', kind: 'INCOME' }, 1);
        await waitForLocks(database, 1);
        // In an object: a promise returned as is would be waited for, with the line uncommitted.
        return { sent };
      });

      expectProblem(await pending.sent, 422, 'CATEGORY_KIND_LOCKED');
      expect(await read(owner, id)).toMatchObject({ kind: 'EXPENSE', version: 1 });
    });

    it('leaves the name and the archiving free', async () => {
      const owner = await newOwner();
      const { id } = await create(owner);
      await database.asOwner(owner, (client) => use(client, owner, id, false));

      const renamed = await change(owner, id, { name: 'Food', kind: 'EXPENSE' }, 1);
      const archived = await archive(owner, id, 2);

      expect(categoryOf(renamed)).toMatchObject({ name: 'Food', version: 2 });
      expect(categoryOf(archived)).toMatchObject({ version: 3 });
    });
  });

  it('archives a category, then restores it, with an audit event for each', async () => {
    const owner = await newOwner();
    const created = await create(owner);
    const start = Date.now();

    const first = await archive(owner, created.id, 1);

    expect(first.status).toBe(200);
    expect(first.headers).toHaveProperty('etag', '"2"');
    const archived = categoryOf(first);
    expect(archived).toEqual({ ...created, archivedAt: archived.archivedAt, version: 2 });
    expect(Date.parse(archived.archivedAt ?? '')).toBeGreaterThanOrEqual(start);
    expect(Date.parse(archived.archivedAt ?? '')).toBeLessThanOrEqual(Date.now());
    expect(await read(owner, created.id)).toEqual(archived);

    const second = await unarchive(owner, created.id, 2);

    expect(second.status).toBe(200);
    expect(second.headers).toHaveProperty('etag', '"3"');
    const restored = { ...created, version: 3 };
    expect(categoryOf(second)).toEqual(restored);
    expect(await read(owner, created.id)).toEqual(restored);
    expect(await eventsOf(owner, created.id)).toEqual([
      { action: 'category.archived', before: created, after: archived },
      { action: 'category.unarchived', before: archived, after: restored },
    ]);
  });

  /** Each change, on a category that it would really change. */
  const rename: Change = (owner, id, version) =>
    change(owner, id, { name: 'Food', kind: 'EXPENSE' }, version);

  describe.each<[string, Change]>([
    ['a change of name', rename],
    ['an archiving', archive],
    ['a restoration', unarchive],
  ])('%s', (label, apply) => {
    /** A category at version 2, not in the state that `apply` gives. */
    async function changeable(owner: WorkspaceOwner): Promise<CategoryResponse> {
      const { id } = await create(owner);
      return categoryOf(
        label === 'a restoration'
          ? await archive(owner, id, 1)
          : await change(owner, id, { name: 'Shopping', kind: 'EXPENSE' }, 1),
      );
    }

    it('answers 412 from a stale version, and changes nothing', async () => {
      const owner = await newOwner();
      const category = await changeable(owner);

      expectProblem(await apply(owner, category.id, 1), 412, 'CONCURRENT_MODIFICATION');

      expect(await read(owner, category.id)).toEqual(category);
      expect(await eventsOf(owner, category.id)).toHaveLength(1);
    });

    it('answers the category as it is when it is already made', async () => {
      const owner = await newOwner();
      const { id } = await changeable(owner);
      const made = categoryOf(await apply(owner, id, 2));

      // As a client whose first answer was lost: with the version that it had.
      const again = await apply(owner, id, 2);

      expect(again.status).toBe(200);
      expect(categoryOf(again)).toEqual(made);
      expect(made.version).toBe(3);
      expect(await eventsOf(owner, id)).toHaveLength(2);
    });

    it('needs the version', async () => {
      const owner = await newOwner();
      const { id } = await changeable(owner);

      expectProblem(await apply(owner, id), 428, 'IF_MATCH_REQUIRED');
    });

    it('T1: answers 404 for an unknown category, and for the one of another workspace', async () => {
      const [owner, other] = [await newOwner(), await newOwner()];
      const category = await changeable(owner);

      expectProblem(await apply(other, category.id, 2), 404, 'NOT_FOUND');
      expectProblem(await apply(other, uuidv7(), 1), 404, 'NOT_FOUND');
      expect(await read(owner, category.id)).toEqual(category);
    });
  });

  it('checks the version before the rules: the client did not see the current state', async () => {
    const owner = await newOwner();
    const { id } = await create(owner);
    await change(owner, id, { name: 'Food', kind: 'EXPENSE' }, 1);

    const response = await change(owner, id, { name: 'Income', kind: 'EXPENSE' }, 1);

    expectProblem(response, 412, 'CONCURRENT_MODIFICATION');
  });

  /** Writes a transaction whose only line has this category, on a new account. */
  async function use(
    client: PoolClient,
    { id: userId, workspaceId }: WorkspaceOwner,
    categoryId: string,
    isVoided: boolean,
  ): Promise<void> {
    const accountId = uuidv7();
    await client.query(
      `INSERT INTO account (id, workspace_id, name, kind, currency, tracking_start_date, updated_at)
       VALUES ($1, $2, 'Checking', 'CHECKING', 'EUR', '2026-09-01', now())`,
      [accountId, workspaceId],
    );
    const ledger = {
      workspaceId,
      userId,
      accounts: { checking: accountId, savings: '', investment: '' },
      categories: { groceries: categoryId, salary: '', health: '', leisure: '' },
    };
    const operationId = await insertOperation(client, ledger, 'TRANSACTION');
    const amount = '-12.50';
    await insertEntry(client, ledger, {
      operationId,
      account: 'checking',
      date: '2026-10-03',
      amount,
    });
    await insertLine(client, ledger, { operationId, category: 'groceries', amount, position: 0 });
    if (isVoided) {
      await client.query('UPDATE operation SET voided_at = now(), voided_by = $1 WHERE id = $2', [
        userId,
        operationId,
      ]);
    }
  }
});
