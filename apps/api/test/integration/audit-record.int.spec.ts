import type { NestExpressApplication } from '@nestjs/platform-express';
import { CalendarDate, Money } from '@portolens/primitives';
import { v4 as uuidv4, v7 as uuidv7 } from 'uuid';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { AuditLog } from '../../src/modules/platform/application/audit-log.js';
import { NoUnitOfWorkError } from '../../src/modules/platform/application/current-transaction.js';
import {
  RequestContext,
  type Tenant,
} from '../../src/modules/platform/application/request-context.js';
import { UnitOfWork } from '../../src/modules/platform/application/unit-of-work.js';
import { expectProblem } from '../support/expect-problem.js';
import { fromWebApp } from '../support/from-web-app.js';
import { PROBE_TENANT_HEADER, probeTenantHeader } from '../support/tenant-probe.controller.js';
import { startTestApp } from '../support/test-app.js';
import { testConfig } from '../support/test-config.js';
import { useTestDatabase } from './support/test-database.js';

/** What the application records. That nobody can change it is in audit-log.int.spec.ts. */
describe('AuditLog (ADR 0024)', () => {
  const database = useTestDatabase();
  let app: NestExpressApplication;
  let audit: AuditLog;

  beforeAll(async () => {
    app = await startTestApp(testConfig({ DATABASE_URL: database.runtimeUrl }));
    audit = app.get(AuditLog);
  });

  afterAll(async () => {
    await app.close();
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

  /** The events a workspace sees, in the order of its history. */
  async function eventsOf(tenant: Tenant): Promise<Record<string, unknown>[]> {
    const { rows } = await database.asRuntime(tenant, (client) =>
      client.query<Record<string, unknown>>('SELECT * FROM audit_event ORDER BY id'),
    );
    return rows;
  }

  /** Runs `work` as a request of `tenant`, in its transaction. */
  function inRequest(tenant: Tenant, work: () => Promise<void>): Promise<void> {
    return app
      .get(RequestContext)
      .run({ requestId: uuidv7(), tenant }, () => app.get(UnitOfWork).run(work));
  }

  const rename = (tenant: Tenant, name: string, key = uuidv4()) =>
    fromWebApp(app)
      .post('/api/probe/tenant/audited-rename')
      .set(PROBE_TENANT_HEADER, probeTenantHeader(tenant))
      .set('Idempotency-Key', `"${key}"`)
      .send({ name });

  it('records who changed what, in which request', async () => {
    const tenant = await createWorkspace();

    const response = await rename(tenant, 'Renamed');

    expect(response.status).toBe(201);
    expect(await eventsOf(tenant)).toEqual([
      {
        id: expect.any(String) as string,
        workspace_id: tenant.workspaceId,
        actor_user_id: tenant.userId,
        action: 'workspace.renamed',
        entity_type: 'workspace',
        entity_id: tenant.workspaceId,
        before: { name: 'Household' },
        after: { name: 'Renamed' },
        // The identifier the user can quote leads to the event (ADR 0020).
        request_id: response.headers['x-request-id'],
        occurred_at: expect.any(Date) as Date,
      },
    ]);
  });

  it('leaves no event of a request that failed', async () => {
    const tenant = await createWorkspace();

    expectProblem(await rename(tenant, 'fail'), 422, 'MONEY_SCALE_EXCEEDED');

    expect(await eventsOf(tenant)).toEqual([]);
  });

  it('records a request sent twice only once (ADR 0023)', async () => {
    const tenant = await createWorkspace();
    const key = uuidv4();

    await rename(tenant, 'Renamed', key);
    await rename(tenant, 'Renamed', key);

    expect(await eventsOf(tenant)).toHaveLength(1);
  });

  it('keeps amounts as text and dates without a time, in the order they were recorded', async () => {
    const tenant = await createWorkspace();
    const entityId = uuidv7();
    const snapshot = {
      amount: Money.of('-12.50', 'EUR'),
      date: CalendarDate.parse('2026-12-19'),
      lines: [{ label: 'Groceries' }],
    };
    const stored = {
      amount: { amount: '-12.50', currency: 'EUR' },
      date: '2026-12-19',
      lines: [{ label: 'Groceries' }],
    };

    await inRequest(tenant, async () => {
      await audit.record({ action: 'operation.created', entityId, after: snapshot });
      await audit.record({ action: 'operation.deleted', entityId, before: snapshot });
    });

    const events = await eventsOf(tenant);
    expect(events).toMatchObject([
      { action: 'operation.created', before: null, after: stored },
      { action: 'operation.deleted', before: stored, after: null },
    ]);
    // Same transaction, same time: only the identifiers order them.
    expect(events[0]?.['occurred_at']).toEqual(events[1]?.['occurred_at']);
  });

  it('stores an absent snapshot as SQL NULL, which a query can filter on', async () => {
    const tenant = await createWorkspace();
    await inRequest(tenant, () =>
      audit.record({ action: 'operation.created', entityId: uuidv7(), after: {} }),
    );

    const { rows } = await database.asRuntime(tenant, (client) =>
      client.query('SELECT before IS NULL AS absent FROM audit_event'),
    );

    expect(rows).toEqual([{ absent: true }]);
  });

  it('shows the events of a workspace to this workspace only', async () => {
    const [first, second] = [await createWorkspace(), await createWorkspace()];

    await rename(first, 'Renamed');

    expect(await eventsOf(first)).toHaveLength(1);
    expect(await eventsOf(second)).toEqual([]);
  });

  it('fails outside of a transaction, where the event could outlive its change', async () => {
    const tenant = await createWorkspace();

    const recording = app
      .get(RequestContext)
      .run({ requestId: uuidv7(), tenant }, () =>
        audit.record({ action: 'workspace.renamed', entityId: tenant.workspaceId }),
      );

    await expect(recording).rejects.toThrow(NoUnitOfWorkError);
  });
});
