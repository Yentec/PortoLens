import { Logger } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { v7 as uuidv7 } from 'uuid';
import { afterAll, afterEach, beforeAll, describe, expect, it, onTestFinished, vi } from 'vitest';

import type { Tenant } from '../../src/modules/platform/application/request-context.js';
import { expectProblem } from '../support/expect-problem.js';
import { fromWebApp } from '../support/from-web-app.js';
import { PROBE_TENANT_HEADER, probeTenantHeader } from '../support/tenant-probe.controller.js';
import { startTestApp } from '../support/test-app.js';
import { testConfig } from '../support/test-config.js';
import { useTestDatabase } from './support/test-database.js';

describe('one transaction per request (ADR 0021)', () => {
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

  /** A workspace of its own for each test: data stays until the end of the file. */
  async function createWorkspace(): Promise<Tenant> {
    const tenant = { workspaceId: uuidv7(), userId: uuidv7() };
    await database.asRuntime(tenant, (client) =>
      client.query(`INSERT INTO workspace (id, name, updated_at) VALUES ($1, 'Household', now())`, [
        tenant.workspaceId,
      ]),
    );
    return tenant;
  }

  /** What is committed, read on another connection. */
  async function committedName(tenant: Tenant): Promise<string | undefined> {
    const { rows } = await database.asRuntime(tenant, (client) =>
      client.query<{ name: string }>('SELECT name FROM workspace'),
    );
    return rows[0]?.name;
  }

  const get = (path: string, tenant: Tenant) =>
    request(app.getHttpServer())
      .get(`/api/probe/tenant/${path}`)
      .set(PROBE_TENANT_HEADER, probeTenantHeader(tenant));

  const post = (path: string, tenant: Tenant, body: object = {}) =>
    fromWebApp(app)
      .post(`/api/probe/tenant/${path}`)
      .set(PROBE_TENANT_HEADER, probeTenantHeader(tenant))
      .set('Idempotency-Key', `"${uuidv7()}"`)
      .send(body);

  it('runs the controller in the transaction of its tenant, and shows no other workspace', async () => {
    const tenant = await createWorkspace();
    await createWorkspace(); // another one, which must stay invisible

    const response = await get('workspaces', tenant);

    expect(response.status).toBe(200);
    expect(response.body).toEqual([{ id: tenant.workspaceId, name: 'Household' }]);
  });

  it('commits what the request wrote before it answers', async () => {
    const tenant = await createWorkspace();

    const response = await post('rename', tenant, { name: 'Renamed' });

    expect(response.status).toBe(201);
    expect(await committedName(tenant)).toBe('Renamed');
  });

  it('rolls back what the request wrote when it fails, and keeps its error', async () => {
    const tenant = await createWorkspace();

    const response = await post('rename-then-fail', tenant, { name: 'Renamed' });

    expectProblem(response, 422, 'MONEY_SCALE_EXCEEDED');
    expect(await committedName(tenant)).toBe('Household');
  });

  it('answers 500, never a success, when the COMMIT fails', async () => {
    const logError = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const tenant = await createWorkspace();

    const response = await post('invalid-operation', tenant);

    expectProblem(response, 500, 'INTERNAL_ERROR');
    expect(logError).toHaveBeenCalledExactlyOnceWith(
      'Unexpected error: DriverAdapterError (23514)',
      expect.any(String),
    );
  });

  it('refuses to write during a GET', async () => {
    const logError = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const tenant = await createWorkspace();

    const response = await get('rename', tenant);

    expectProblem(response, 500, 'INTERNAL_ERROR');
    expect(logError.mock.calls[0]?.[0]).toContain('25006');
    expect(await committedName(tenant)).toBe('Household');
  });

  it('opens no transaction without a tenant: a query fails instead of finding nothing', async () => {
    const logError = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);

    const response = await request(app.getHttpServer()).get('/api/probe/tenant/workspaces');

    expectProblem(response, 500, 'INTERNAL_ERROR');
    expect(logError.mock.calls[0]?.[0]).toContain('NoUnitOfWorkError');
  });

  it('answers 503 when the database is unreachable, before the controller runs', async () => {
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const offline = await startTestApp();
    onTestFinished(() => offline.close());

    const response = await request(offline.getHttpServer())
      .get('/api/probe/tenant/workspaces')
      .set(PROBE_TENANT_HEADER, probeTenantHeader({ workspaceId: uuidv7(), userId: uuidv7() }));

    expectProblem(response, 503, 'SERVICE_UNAVAILABLE');
  });
});
