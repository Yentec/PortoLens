import { Logger } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { v4 as uuidv4, v7 as uuidv7 } from 'uuid';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import type { Tenant } from '../../src/modules/platform/application/request-context.js';
import { expectProblem } from '../support/expect-problem.js';
import { fromWebApp } from '../support/from-web-app.js';
import { PROBE_TENANT_HEADER, probeTenantHeader } from '../support/tenant-probe.controller.js';
import { startTestApp } from '../support/test-app.js';
import { testConfig } from '../support/test-config.js';
import { useTestDatabase } from './support/test-database.js';

const BODY = { note: 'Groceries', tags: ['a', 'b'], delay: 0 };

describe('idempotency keys (ADR 0023)', () => {
  const database = useTestDatabase();
  let app: NestExpressApplication;

  beforeAll(async () => {
    app = await startTestApp(testConfig({ DATABASE_URL: database.runtimeUrl }));
  });

  afterAll(async () => {
    await app.close();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  /** A workspace named `x`, of its own for each test: data stays until the end of the file. */
  async function createWorkspace(): Promise<Tenant> {
    const tenant = { workspaceId: uuidv7(), userId: uuidv7() };
    await database.asRuntime(tenant, (client) =>
      client.query(`INSERT INTO workspace (id, name, updated_at) VALUES ($1, 'x', now())`, [
        tenant.workspaceId,
      ]),
    );
    return tenant;
  }

  /** `x`, followed by one suffix for each time the `append` probe ran and was committed. */
  async function committedName(tenant: Tenant): Promise<string | undefined> {
    const { rows } = await database.asRuntime(tenant, (client) =>
      client.query<{ name: string }>('SELECT name FROM workspace'),
    );
    return rows[0]?.name;
  }

  interface KeyRow {
    key: string;
    status: number;
    body: unknown;
    /** Until the key expires. */
    hours: number;
  }

  async function storedKeys(tenant: Tenant): Promise<KeyRow[]> {
    const { rows } = await database.asRuntime(tenant, (client) =>
      client.query<KeyRow>(
        `SELECT key, response_status AS status, response_body AS body,
                extract(epoch FROM expires_at - now())::float / 3600 AS hours
           FROM idempotency_key`,
      ),
    );
    return rows;
  }

  /** POST to a tenant probe. `key` is sent between quotes. */
  const post = (path: string, tenant: Tenant, key: string, body: object | string = BODY) =>
    fromWebApp(app)
      .post(`/api/probe/tenant/${path}`)
      .set(PROBE_TENANT_HEADER, probeTenantHeader(tenant))
      .set('Idempotency-Key', `"${key}"`)
      .set('Content-Type', 'application/json')
      .send(body);

  it('runs a new request and keeps its response for 24 hours', async () => {
    const tenant = await createWorkspace();
    const key = uuidv4();

    const response = await post('append/+', tenant, key);

    expect(response.status).toBe(202);
    expect(response.body).toEqual({ note: 'Groceries', suffix: '+' });
    expect(await committedName(tenant)).toBe('x+');
    const [stored] = await storedKeys(tenant);
    expect(stored).toMatchObject({ key, status: 202, body: response.body as unknown });
    expect(stored?.hours).toBeGreaterThan(23.9);
    expect(stored?.hours).toBeLessThanOrEqual(24);
  });

  it('answers a request sent again as the first time, without running it', async () => {
    const tenant = await createWorkspace();
    const key = uuidv4();
    const first = await post('append/+', tenant, key);

    const again = await post('append/+', tenant, key);
    // The same data, written in another way.
    const reordered = await post(
      'append/+',
      tenant,
      key,
      '{ "delay": 0, "tags": ["a", "b"], "note": "Groceries" }',
    );

    for (const replayed of [again, reordered]) {
      expect(replayed.status).toBe(202);
      expect(replayed.body).toEqual(first.body);
    }
    expect(await committedName(tenant)).toBe('x+');
  });

  it.each([
    ['no key', undefined],
    ['a key without quotes', uuidv4()],
    ['a key that is not a UUID', '"payment-1"'],
  ])('refuses a POST with %s, before it runs', async (_label, header) => {
    const tenant = await createWorkspace();
    const sent = fromWebApp(app)
      .post('/api/probe/tenant/append/+')
      .set(PROBE_TENANT_HEADER, probeTenantHeader(tenant));

    const response = await (header === undefined ? sent : sent.set('Idempotency-Key', header)).send(
      BODY,
    );

    expectProblem(response, 400, 'IDEMPOTENCY_KEY_INVALID');
    expect(await committedName(tenant)).toBe('x');
  });

  it('refuses a key already used for another body, resource or user', async () => {
    const tenant = await createWorkspace();
    const key = uuidv4();
    await post('append/+', tenant, key);

    const otherBody = await post('append/+', tenant, key, { ...BODY, note: 'Rent' });
    const otherResource = await post('append/-', tenant, key);
    const otherUser = await post('append/+', { ...tenant, userId: uuidv7() }, key);

    for (const response of [otherBody, otherResource, otherUser]) {
      expectProblem(response, 422, 'IDEMPOTENCY_KEY_REUSED');
      expect(response.text).not.toContain('Groceries');
    }
    expect(await committedName(tenant)).toBe('x+');
  });

  it('runs one of two simultaneous requests, answers 409 to the other, then replays', async () => {
    const tenant = await createWorkspace();
    const key = uuidv4();
    const slow = { ...BODY, delay: 500 };

    const responses = await Promise.all([
      post('append/+', tenant, key, slow),
      post('append/+', tenant, key, slow),
    ]);
    responses.sort((a, b) => a.status - b.status);

    expect(responses[0].status).toBe(202);
    expectProblem(responses[1], 409, 'IDEMPOTENCY_KEY_IN_USE');
    expect((await post('append/+', tenant, key, slow)).status).toBe(202);
    expect(await committedName(tenant)).toBe('x+');
  });

  it('replays whatever was committed, even a response that is not a success', async () => {
    const tenant = await createWorkspace();
    const key = uuidv4();
    const body = { ...BODY, status: 409 };

    const first = await post('append/+', tenant, key, body);
    const again = await post('append/+', tenant, key, body);

    for (const response of [first, again]) {
      expect(response.status).toBe(409);
      expect(response.body).toEqual({ note: 'Groceries', suffix: '+' });
    }
    // Run again, it would have written twice.
    expect(await committedName(tenant)).toBe('x+');
  });

  it('does not keep the key of a request that failed, which can then run', async () => {
    const tenant = await createWorkspace();
    const key = uuidv4();

    const failed = await post('rename-then-fail', tenant, key, { name: 'y' });

    expectProblem(failed, 422, 'MONEY_SCALE_EXCEEDED');
    expect(await storedKeys(tenant)).toEqual([]);
    // Nothing is left of the first use of the key: even another request may take it.
    expect((await post('append/+', tenant, key)).status).toBe(202);
    expect(await committedName(tenant)).toBe('x+');
  });

  it('does not keep the key when the COMMIT fails', async () => {
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const tenant = await createWorkspace();

    const response = await post('invalid-operation', tenant, uuidv4(), {});

    expectProblem(response, 500, 'INTERNAL_ERROR');
    expect(await storedKeys(tenant)).toEqual([]);
  });

  it('runs a request again once its key has expired, and keeps the new response', async () => {
    const tenant = await createWorkspace();
    const key = uuidv4();
    await post('append/+', tenant, key);
    await database.asRuntime(tenant, (client) =>
      client.query(`UPDATE idempotency_key SET expires_at = now() - interval '1 second'`),
    );

    const response = await post('append/-', tenant, key);

    expect(response.body).toEqual({ note: 'Groceries', suffix: '-' });
    expect(await committedName(tenant)).toBe('x+-');
    const stored = await storedKeys(tenant);
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({ key, body: response.body as unknown });
    expect(stored[0]?.hours).toBeGreaterThan(23.9);
  });

  it('keeps the keys of each workspace apart', async () => {
    const [first, second] = [await createWorkspace(), await createWorkspace()];
    const key = uuidv4();

    await post('append/+', first, key);
    const response = await post('append/-', second, key);

    expect(response.status).toBe(202);
    expect(await committedName(first)).toBe('x+');
    expect(await committedName(second)).toBe('x-');
  });

  it('asks for no key outside of a POST made for a tenant', async () => {
    const tenant = await createWorkspace();

    const read = await request(app.getHttpServer())
      .get('/api/probe/tenant/workspaces')
      .set(PROBE_TENANT_HEADER, probeTenantHeader(tenant));
    const withoutTenant = await fromWebApp(app).post('/api/probe/body').send({});

    expect(read.status).toBe(200);
    expect(withoutTenant.status).toBe(201);
  });
});
