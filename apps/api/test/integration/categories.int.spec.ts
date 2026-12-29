import type { NestExpressApplication } from '@nestjs/platform-express';
import { categoriesResponseSchema, categoryResponseSchema } from '@portolens/contracts';
import type { Response } from 'supertest';
import { v4 as uuidv4 } from 'uuid';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { expectProblem } from '../support/expect-problem.js';
import { fromWebApp } from '../support/from-web-app.js';
import { startTestApp } from '../support/test-app.js';
import { testConfig } from '../support/test-config.js';
import { type SignedInUser, signInNewUser } from './support/signed-in-user.js';
import { useTestDatabase } from './support/test-database.js';
import { waitForLocks } from './support/wait-for-locks.js';

/** Someone with a workspace, which starts with the categories "Expenses" and "Income". */
interface Owner extends SignedInUser {
  readonly workspaceId: string;
}

describe('categories (ADR 0040)', () => {
  const database = useTestDatabase();
  let app: NestExpressApplication;

  beforeAll(async () => {
    app = await startTestApp(testConfig({ DATABASE_URL: database.runtimeUrl }));
  });

  afterAll(async () => {
    await app.close();
  });

  async function newOwner(): Promise<Owner> {
    const user = await signInNewUser(app, database);
    const response = await fromWebApp(app)
      .post('/api/v1/workspaces')
      .set('Cookie', user.cookie)
      .send({ name: 'Household', timezone: 'Europe/Paris', language: 'en' });
    return { ...user, workspaceId: idOf(response) };
  }

  const idOf = (response: Response) => (response.body as { id: string }).id;

  const urlOf = ({ workspaceId }: Owner) => `/api/v1/workspaces/${workspaceId}/categories`;

  const list = (owner: Owner) => fromWebApp(app).get(urlOf(owner)).set('Cookie', owner.cookie);

  const create = (owner: Owner, body: object, key: string = uuidv4()) =>
    fromWebApp(app)
      .post(urlOf(owner))
      .set('Cookie', owner.cookie)
      .set('Idempotency-Key', `"${key}"`)
      .send(body);

  const namesOf = async (owner: Owner) =>
    categoriesResponseSchema.parse((await list(owner)).body).items.map(({ name }) => name);

  /** The last events of the workspace, the newest first. */
  const eventsOf = async ({ workspaceId }: Owner) => {
    const { rows } = await database.asRuntime({ workspaceId }, (client) =>
      client.query(
        `SELECT actor_user_id, action, entity_type, entity_id, before, after, request_id
           FROM audit_event ORDER BY id DESC`,
      ),
    );
    return rows as Record<string, unknown>[];
  };

  describe('list', () => {
    it('gives the categories in the order of their names, accents included', async () => {
      const owner = await newOwner();
      for (const name of ['Épargne', 'eau', 'Loisirs', 'Énergie']) {
        expect((await create(owner, { name, kind: 'EXPENSE' })).status).toBe(201);
      }

      const response = await list(owner);

      expect(response.status).toBe(200);
      expect(response.headers).not.toHaveProperty('etag');
      const { items } = categoriesResponseSchema.strict().parse(response.body);
      expect(items.map(({ name }) => name)).toEqual([
        'eau',
        'Énergie',
        'Épargne',
        'Expenses',
        'Income',
        'Loisirs',
      ]);
    });

    it('includes the archived ones, with their date', async () => {
      const owner = await newOwner();
      const id = idOf(await create(owner, { name: 'Tobacco', kind: 'EXPENSE' }));
      await archive(owner, id);

      const { items } = categoriesResponseSchema.parse((await list(owner)).body);

      expect(items.find((item) => item.id === id)).toMatchObject({
        name: 'Tobacco',
        archivedAt: '2026-12-01T08:00:00.000Z',
      });
    });
  });

  describe('creation', () => {
    it('answers the category, at its first version', async () => {
      const owner = await newOwner();

      const created = await create(owner, { name: ' Groceries ', kind: 'EXPENSE' });

      expect(created.status).toBe(201);
      expect(created.headers).toHaveProperty('etag', '"1"');
      expect(categoryResponseSchema.strict().parse(created.body)).toEqual({
        id: idOf(created),
        name: 'Groceries',
        kind: 'EXPENSE',
        archivedAt: null,
        version: 1,
      });
      expect((await list(owner)).body).toMatchObject({
        items: expect.arrayContaining([created.body]) as unknown,
      });
    });

    it('leaves an audit event with the whole category', async () => {
      const owner = await newOwner();

      const created = await create(owner, { name: 'Groceries', kind: 'EXPENSE' });

      expect((await eventsOf(owner))[0]).toEqual({
        actor_user_id: owner.id,
        action: 'category.created',
        entity_type: 'category',
        entity_id: idOf(created),
        before: null,
        after: created.body as unknown,
        request_id: created.headers['x-request-id'],
      });
    });

    it('creates nothing more when it is sent again, and gives the same answer', async () => {
      const owner = await newOwner();
      const key = uuidv4();
      const first = await create(owner, { name: 'Groceries', kind: 'EXPENSE' }, key);

      const second = await create(owner, { name: 'Groceries', kind: 'EXPENSE' }, key);

      expect(second.status).toBe(201);
      expect(second.body).toEqual(first.body);
      expect(second.headers).toHaveProperty('etag', '"1"');
      expect(await namesOf(owner)).toEqual(['Expenses', 'Groceries', 'Income']);
    });

    it('refuses what the contract refuses', async () => {
      const owner = await newOwner();

      const response = await create(owner, { name: ' ', kind: 'TRANSFER' });

      expectProblem(response, 400, 'VALIDATION_FAILED');
      expect(response.body).toMatchObject({
        errors: [
          { path: ['name'], code: 'too_small' },
          { path: ['kind'], code: 'invalid_value' },
        ],
      });
    });
  });

  describe('name', () => {
    it.each([
      ['in another case', 'ÉPARGNE'],
      ['with its accent written apart', 'E\u0301pargne'],
    ])('K1: refuses a name already taken, %s', async (_label, name) => {
      const owner = await newOwner();
      await create(owner, { name: 'Épargne', kind: 'EXPENSE' });

      // Another kind does not make another name.
      const response = await create(owner, { name, kind: 'INCOME' });

      expectProblem(response, 409, 'CATEGORY_NAME_TAKEN');
      expect(await namesOf(owner)).toEqual(['Épargne', 'Expenses', 'Income']);
    });

    it('K1: tells when the name is the one of an archived category', async () => {
      const owner = await newOwner();
      await archive(owner, idOf(await create(owner, { name: 'Tobacco', kind: 'EXPENSE' })));

      const response = await create(owner, { name: 'tobacco', kind: 'EXPENSE' });

      expectProblem(response, 409, 'ARCHIVED_CATEGORY_NAME_TAKEN');
    });

    it('K1: refuses a name that a simultaneous request is taking', async () => {
      const owner = await newOwner();
      const { workspaceId } = owner;

      const pending = await database.asRuntime({ workspaceId }, async (client) => {
        await client.query(
          `INSERT INTO category (id, workspace_id, name, kind, updated_at)
           VALUES (gen_random_uuid(), $1, 'Groceries', 'EXPENSE', now())`,
          [workspaceId],
        );
        // Not visible yet: the request finds the name free, then waits for this transaction.
        const sent = create(owner, { name: 'groceries', kind: 'EXPENSE' }).then((sent) => sent);
        await waitForLocks(database, 1);
        // In an object: a promise returned as is would be waited for, with the name still held.
        return { response: sent };
      });

      expectProblem(await pending.response, 409, 'CATEGORY_NAME_TAKEN');
      expect(await namesOf(owner)).toEqual(['Expenses', 'Groceries', 'Income']);
    });

    it('takes a name with characters that mean something in SQL for what it is', async () => {
      const owner = await newOwner();
      await create(owner, { name: 'Rent', kind: 'EXPENSE' });

      expect((await create(owner, { name: 'R_n%', kind: 'EXPENSE' })).status).toBe(201);
    });
  });

  it('T1: shows and changes the categories of its workspace only', async () => {
    const owner = await newOwner();
    const other = await newOwner();
    await create(owner, { name: 'Groceries', kind: 'EXPENSE' });
    const intruder = { ...other, workspaceId: owner.workspaceId };

    expectProblem(await list(intruder), 404, 'NOT_FOUND');
    expectProblem(await create(intruder, { name: 'Mine', kind: 'INCOME' }), 404, 'NOT_FOUND');

    // The same name is free in another workspace.
    expect((await create(other, { name: 'Groceries', kind: 'EXPENSE' })).status).toBe(201);
    expect(await namesOf(owner)).toEqual(['Expenses', 'Groceries', 'Income']);
  });

  async function archive({ workspaceId }: Owner, id: string): Promise<void> {
    await database.asRuntime({ workspaceId }, (client) =>
      client.query(`UPDATE category SET archived_at = '2026-12-01T08:00:00Z' WHERE id = $1`, [id]),
    );
  }
});
