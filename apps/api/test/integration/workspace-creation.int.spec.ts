import { Logger } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { meResponseSchema, workspaceResponseSchema } from '@portolens/contracts';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { DefaultCategories } from '../../src/modules/ledger/application/default-categories.js';
import { IdGenerator } from '../../src/modules/platform/application/id-generator.js';
import { expectProblem } from '../support/expect-problem.js';
import { fromWebApp } from '../support/from-web-app.js';
import { startTestApp } from '../support/test-app.js';
import { testConfig } from '../support/test-config.js';
import { type SignedInUser, signInNewUser } from './support/signed-in-user.js';
import { useTestDatabase } from './support/test-database.js';

const NEW_WORKSPACE = { name: 'Household', timezone: 'America/New_York', language: 'en' };

describe('workspace creation (ADR 0035)', () => {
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

  const create = ({ cookie }: SignedInUser, body: object = NEW_WORKSPACE) =>
    fromWebApp(app).post('/api/v1/workspaces').set('Cookie', cookie).send(body);

  const get = (path: string, { cookie }: SignedInUser) =>
    request(app.getHttpServer()).get(path).set('Cookie', cookie);

  const idOf = (response: { body: unknown }) => (response.body as { id: string }).id;

  const categoriesOf = async (workspaceId: string) => {
    const { rows } = await database.asRuntime({ workspaceId }, (client) =>
      client.query<{ id: string; name: string; kind: string }>(
        'SELECT id, name, kind FROM category ORDER BY id',
      ),
    );
    return rows;
  };

  it('creates a workspace that its user owns and can open', async () => {
    const user = await signInNewUser(app, database);

    const created = await create(user);

    expect(created.status).toBe(201);
    const id = idOf(created);
    const { name, timezone } = NEW_WORKSPACE;
    expect(created.body).toEqual({ id, name, baseCurrency: 'EUR', timezone });
    expect(workspaceResponseSchema.parse(created.body)).toEqual(created.body);
    const opened = await get(`/api/v1/workspaces/${id}`, user);
    expect(opened.status).toBe(200);
    expect(opened.body).toEqual(created.body);
    expect((await get('/api/v1/me', user)).body).toMatchObject({
      workspaces: [{ id, role: 'OWNER' }],
    });
  });

  it.each([
    ['en', 'Income', 'Expenses'],
    ['fr', 'Revenus', 'Dépenses'],
  ])('starts with one category per kind, named in "%s"', async (language, income, expenses) => {
    const user = await signInNewUser(app, database);

    const created = await create(user, { ...NEW_WORKSPACE, language });

    expect(created.status).toBe(201);
    expect(await categoriesOf(idOf(created))).toMatchObject([
      { name: income, kind: 'INCOME' },
      { name: expenses, kind: 'EXPENSE' },
    ]);
  });

  it('leaves an audit event for each creation, with the identifier of the request', async () => {
    const user = await signInNewUser(app, database);

    const created = await create(user);

    const workspaceId = idOf(created);
    const { rows } = await database.asRuntime({ workspaceId, userId: user.id }, (client) =>
      client.query(
        `SELECT actor_user_id, action, entity_id, before, after, request_id
           FROM audit_event ORDER BY id`,
      ),
    );
    const [income, expenses] = await categoriesOf(workspaceId);
    const event = {
      actor_user_id: user.id,
      before: null,
      request_id: created.headers['x-request-id'],
    };
    const fresh = { archivedAt: null, version: 1 };
    expect(rows).toEqual([
      {
        ...event,
        action: 'workspace.created',
        entity_id: workspaceId,
        after: created.body as unknown,
      },
      {
        ...event,
        action: 'category.created',
        entity_id: income?.id,
        after: { ...income, ...fresh },
      },
      {
        ...event,
        action: 'category.created',
        entity_id: expenses?.id,
        after: { ...expenses, ...fresh },
      },
    ]);
  });

  it('saves no workspace without its categories', async () => {
    const user = await signInNewUser(app, database);
    const failure = vi.spyOn(app.get(DefaultCategories), 'create');
    failure.mockRejectedValueOnce(new Error('No category today.'));
    const errors = vi.spyOn(Logger.prototype, 'error').mockReturnValue(undefined);

    expectProblem(await create(user), 500, 'INTERNAL_ERROR');

    expect((await get('/api/v1/me', user)).body).toMatchObject({ workspaces: [] });
    expect((await create(user)).status).toBe(201);
    // The failure above, and nothing else.
    expect(errors).toHaveBeenCalledOnce();
  });

  it('answers 409 to a second creation, and saves nothing of it', async () => {
    const user = await signInNewUser(app, database);
    const first = idOf(await create(user));
    const generated = vi.spyOn(app.get(IdGenerator), 'next');

    const second = await create(user, { ...NEW_WORKSPACE, name: 'Another one' });

    expectProblem(second, 409, 'WORKSPACE_ALREADY_EXISTS');
    // The identifiers of the request: its own one, then the one of the refused workspace.
    const identifiers = generated.mock.results.map(({ value }) => String(value));
    expect(identifiers).toHaveLength(2);
    for (const workspaceId of identifiers) {
      const { rowCount } = await database.asRuntime({ workspaceId }, (client) =>
        client.query('SELECT 1 FROM workspace'),
      );
      expect(rowCount).toBe(0);
    }
    expect((await get('/api/v1/me', user)).body).toMatchObject({ workspaces: [{ id: first }] });
  });

  it('creates one workspace when several requests arrive together', async () => {
    const user = await signInNewUser(app, database);

    const responses = await Promise.all(Array.from({ length: 5 }, () => create(user)));

    expect(responses.map(({ status }) => status).sort()).toEqual([201, 409, 409, 409, 409]);
    const me = meResponseSchema.parse((await get('/api/v1/me', user)).body);
    expect(me.workspaces).toHaveLength(1);
  });

  it('lets every user have their own, which nobody else can open', async () => {
    const user = await signInNewUser(app, database);
    const other = await signInNewUser(app, database);
    await create(user);

    const ofOther = await create(other);

    expect(ofOther.status).toBe(201);
    expectProblem(await get(`/api/v1/workspaces/${idOf(ofOther)}`, user), 404, 'NOT_FOUND');
  });

  it.each([
    ['a name made of spaces', { name: '  ' }, { path: ['name'], code: 'too_small' }],
    ['an unknown time zone', { timezone: 'Etc/Unknown' }, { path: ['timezone'], code: 'custom' }],
    ['an unknown language', { language: 'de' }, { path: ['language'], code: 'invalid_value' }],
    [
      'an identifier chosen by the client',
      { id: '0193c4f2-7a1e-7c3d-9f00-2b8e5a6d4c10' },
      { path: ['id'], code: 'unrecognized_keys' },
    ],
  ])('refuses %s', async (_label, change, error) => {
    const user = await signInNewUser(app, database);

    const response = await create(user, { ...NEW_WORKSPACE, ...change });

    expectProblem(response, 400, 'VALIDATION_FAILED');
    expect(response.body).toMatchObject({ errors: [error] });
    expect((await get('/api/v1/me', user)).body).toMatchObject({ workspaces: [] });
  });
});
