import { Logger } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Response } from 'supertest';
import { v4 as uuidv4, v7 as uuidv7 } from 'uuid';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { expectProblem } from '../support/expect-problem.js';
import { fromWebApp } from '../support/from-web-app.js';
import { startTestApp } from '../support/test-app.js';
import { testConfig } from '../support/test-config.js';
import type { Item } from '../support/versioned-probe.controller.js';
import { type SignedInUser, signInNewUser } from './support/signed-in-user.js';
import { useTestDatabase } from './support/test-database.js';

interface Sent {
  readonly body?: object;
  readonly ifMatch?: string;
  /** A new one by default. */
  readonly key?: string;
}

describe('versions of the entities (ADR 0038)', () => {
  const database = useTestDatabase();
  let app: NestExpressApplication;
  let user: SignedInUser;
  let workspaceId: string;

  beforeAll(async () => {
    app = await startTestApp(testConfig({ DATABASE_URL: database.runtimeUrl }));
    user = await signInNewUser(app, database);
    const response = await fromWebApp(app)
      .post('/api/v1/workspaces')
      .set('Cookie', user.cookie)
      .send({ name: 'Household', timezone: 'Europe/Paris', language: 'en' });
    workspaceId = (response.body as { id: string }).id;
  });

  afterAll(async () => {
    await app.close();
  });

  async function send(
    method: 'get' | 'post' | 'put' | 'patch' | 'delete',
    path: string,
    { body = {}, ifMatch, key = uuidv4() }: Sent = {},
  ): Promise<Response> {
    const url = `/api/probe/workspaces/${workspaceId}/items${path}`;
    const request = fromWebApp(app)[method](url).set('Cookie', user.cookie);
    if (ifMatch !== undefined) {
      request.set('If-Match', ifMatch);
    }
    if (method === 'post') {
      request.set('Idempotency-Key', `"${key}"`);
    }
    return method === 'get' ? request : request.send(body);
  }

  const itemOf = (response: Response) => response.body as Item;

  /** An item of its own for each test, at version 1. */
  async function createItem(): Promise<Item> {
    return itemOf(await send('post', '', { body: { name: `Item ${uuidv4()}` } }));
  }

  /** How many requests wait for a row that another transaction holds. */
  async function waitingForLock(): Promise<number | undefined> {
    const { rows } = await database.asRuntime({}, (client) =>
      client.query<{ count: number }>(
        `SELECT count(*)::int AS count FROM pg_stat_activity
          WHERE datname = current_database() AND wait_event_type = 'Lock'`,
      ),
    );
    return rows[0]?.count;
  }

  const readItem = async ({ id }: Item) => itemOf(await send('get', `/${id}`));

  describe('ETag', () => {
    it('is the version of the entity that was read or created', async () => {
      const created = await send('post', '', { body: { name: 'Groceries' } });
      const read = await send('get', `/${itemOf(created).id}`);

      for (const response of [created, read]) {
        expect(response.body).toMatchObject({ version: 1 });
        expect(response.headers).toHaveProperty('etag', '"1"');
      }
    });

    it('is the new version after a command', async () => {
      const { id } = await createItem();

      const response = await send('post', `/${id}/archive`, { ifMatch: '"1"' });

      expect(response.body).toMatchObject({ archived: true, version: 2 });
      expect(response.headers).toHaveProperty('etag', '"2"');
    });

    it('is absent after a PUT, whose answer is not what was sent (RFC 9110)', async () => {
      const { id } = await createItem();

      const response = await send('put', `/${id}`, { body: { name: '  Rent ' }, ifMatch: '"1"' });

      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({ name: 'Rent', version: 2 });
      expect(response.headers).not.toHaveProperty('etag');
    });

    it('is absent from a list, and from an error', async () => {
      await createItem();

      const list = await send('get', '');
      const unknown = await send('get', `/${uuidv7()}`);

      expect(list.body).not.toEqual([]);
      expect(list.headers).not.toHaveProperty('etag');
      expectProblem(unknown, 404, 'NOT_FOUND');
      expect(unknown.headers).not.toHaveProperty('etag');
    });
  });

  describe('If-Match', () => {
    it.each([
      ['no If-Match', undefined],
      ['any version', '*'],
      ['a weak tag', 'W/"1"'],
      ['several versions', '"1", "2"'],
    ])('refuses a change with %s, and does not make it', async (_label, ifMatch) => {
      const item = await createItem();
      const sent = ifMatch === undefined ? {} : { ifMatch };

      const renamed = await send('put', `/${item.id}`, { body: { name: 'New' }, ...sent });
      const archived = await send('post', `/${item.id}/archive`, sent);

      expectProblem(renamed, 428, 'IF_MATCH_REQUIRED');
      expectProblem(archived, 428, 'IF_MATCH_REQUIRED');
      expect(await readItem(item)).toEqual(item);
    });

    it('is asked for before the rest of the request is checked', async () => {
      const response = await send('put', '/not-a-uuid', { body: { unknown: true } });

      expectProblem(response, 428, 'IF_MATCH_REQUIRED');
    });

    it('refuses a change made from an old version, and keeps the one in between', async () => {
      const item = await createItem();
      await send('put', `/${item.id}`, { body: { name: 'First' }, ifMatch: '"1"' });

      const renamed = await send('put', `/${item.id}`, {
        body: { name: 'Second' },
        ifMatch: '"1"',
      });
      const archived = await send('post', `/${item.id}/archive`, { ifMatch: '"1"' });

      expectProblem(renamed, 412, 'CONCURRENT_MODIFICATION');
      expectProblem(archived, 412, 'CONCURRENT_MODIFICATION');
      expect(await readItem(item)).toMatchObject({ name: 'First', version: 2, archived: false });
    });

    it('lets one of several simultaneous changes through', async () => {
      const item = await createItem();
      const names = ['A', 'B', 'C'].map((letter) => `${letter} ${item.id}`);

      // The item is held until every request waits for it: otherwise they could follow each other,
      // and the test would pass without the lock of the use case.
      const pending = await database.asRuntime({ workspaceId }, async (client) => {
        await client.query('SELECT 1 FROM category WHERE id = $1 FOR UPDATE', [item.id]);
        const sent = names.map((name) =>
          send('put', `/${item.id}`, { body: { name }, ifMatch: '"1"' }),
        );
        await vi.waitFor(
          async () => {
            expect(await waitingForLock()).toBe(names.length);
          },
          { timeout: 4_000, interval: 20 },
        );
        // In an object: a promise returned as is would be waited for, with the item still held.
        return { responses: Promise.all(sent) };
      });
      const responses = await pending.responses;

      const [saved, ...refused] = responses.sort((a, b) => a.status - b.status);
      expect(saved?.status).toBe(200);
      expect(refused).toHaveLength(names.length - 1);
      for (const response of refused) {
        expectProblem(response, 412, 'CONCURRENT_MODIFICATION');
      }
      expect(await readItem(item)).toEqual(saved?.body);
    });

    it('answers 404 for an unknown entity, whatever the version', async () => {
      const response = await send('post', `/${uuidv7()}/archive`, { ifMatch: '"1"' });

      expectProblem(response, 404, 'NOT_FOUND');
    });

    it('accepts an old version when the change is already made: its answer was lost', async () => {
      const item = await createItem();
      const change = { body: { name: `Renamed ${item.id}` }, ifMatch: '"1"' };
      const first = await send('put', `/${item.id}`, change);

      const again = await send('put', `/${item.id}`, change);

      expect(again.status).toBe(200);
      expect(again.body).toEqual(first.body);
      expect(again.body).toMatchObject({ version: 2 });
    });
  });

  describe('with an idempotency key', () => {
    it('replays a command, and its ETag, although the version has changed since', async () => {
      const { id } = await createItem();
      const command = { ifMatch: '"1"', key: uuidv4() };
      const first = await send('post', `/${id}/archive`, command);
      await send('post', `/${id}/unarchive`, { ifMatch: '"2"' });

      const again = await send('post', `/${id}/archive`, command);

      expect(again.status).toBe(200);
      expect(again.body).toEqual(first.body);
      expect(again.headers).toHaveProperty('etag', '"2"');
    });

    it('replays a creation with the same ETag', async () => {
      const creation = { body: { name: 'Leisure' }, key: uuidv4() };
      const first = await send('post', '', creation);

      const again = await send('post', '', creation);

      expect(again.body).toEqual(first.body);
      expect(again.headers).toHaveProperty('etag', '"1"');
    });

    it('refuses the key of a command sent from another version', async () => {
      const item = await createItem();
      const key = uuidv4();
      await send('post', `/${item.id}/archive`, { ifMatch: '"1"', key });
      await send('post', `/${item.id}/unarchive`, { ifMatch: '"2"' });

      const response = await send('post', `/${item.id}/archive`, { ifMatch: '"3"', key });

      // Replaying the first answer would tell the user that the item is archived. It is not.
      expectProblem(response, 422, 'IDEMPOTENCY_KEY_REUSED');
      expect(await readItem(item)).toMatchObject({ archived: false, version: 3 });
    });
  });

  it.each(['put', 'patch', 'delete', 'post'] as const)(
    'a %s that changes an entity without @IfMatch() is a bug: it answers 500 and does nothing',
    async (method) => {
      const logged = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
      const item = await createItem();

      const response = await send(method, `/${item.id}/unchecked`, { ifMatch: '"1"' });

      expectProblem(response, 500, 'INTERNAL_ERROR');
      expect(logged.mock.calls.map(([line]) => String(line))).toEqual([
        expect.stringContaining('UncheckedVersionError'),
      ]);
      expect(await readItem(item)).toEqual(item);
    },
  );
});
