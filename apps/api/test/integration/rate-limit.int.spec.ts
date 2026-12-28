import type { NestExpressApplication } from '@nestjs/platform-express';
import { v4 as uuidv4, v7 as uuidv7 } from 'uuid';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { expectProblem } from '../support/expect-problem.js';
import { fromWebApp } from '../support/from-web-app.js';
import { PROBE_TENANT_HEADER, probeTenantHeader } from '../support/tenant-probe.controller.js';
import { startTestApp } from '../support/test-app.js';
import { testConfig } from '../support/test-config.js';
import { useTestDatabase } from './support/test-database.js';

describe('Rate limit and idempotency keys (ADR 0026, ADR 0023)', () => {
  const database = useTestDatabase();
  let app: NestExpressApplication;

  beforeAll(async () => {
    app = await startTestApp(
      testConfig({ DATABASE_URL: database.runtimeUrl, RATE_LIMIT_PER_MINUTE: '1' }),
    );
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  afterAll(async () => {
    await app.close();
  });

  it('leaves the key of a refused request free, so that the same one can be sent again', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const tenant = { workspaceId: uuidv7(), userId: uuidv7() };
    await database.asRuntime(tenant, (client) =>
      client.query(`INSERT INTO workspace (id, name, updated_at) VALUES ($1, 'Household', now())`, [
        tenant.workspaceId,
      ]),
    );
    const rename = (name: string, key: string) =>
      fromWebApp(app)
        .post('/api/probe/tenant/audited-rename')
        .set(PROBE_TENANT_HEADER, probeTenantHeader(tenant))
        .set('Idempotency-Key', `"${key}"`)
        .send({ name });
    const storedName = async () => {
      const { rows } = await database.asRuntime(tenant, (client) =>
        client.query<{ name: string }>('SELECT name FROM workspace'),
      );
      return rows[0]?.name;
    };
    const key = uuidv4();

    expect((await rename('First', uuidv4())).status).toBe(201);
    expectProblem(await rename('Second', key), 429, 'RATE_LIMITED');
    expect(await storedName()).toBe('First');

    vi.setSystemTime(Date.now() + 61_000);
    expect((await rename('Second', key)).status).toBe(201);
    expect(await storedName()).toBe('Second');
  });
});
