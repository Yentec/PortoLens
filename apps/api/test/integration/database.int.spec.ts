import { Logger } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { readinessResponseSchema } from '@portolens/contracts';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { describeError } from '../../src/modules/platform/application/describe-error.js';
import { RequestContext } from '../../src/modules/platform/application/request-context.js';
import { PrismaService } from '../../src/modules/platform/infrastructure/prisma.service.js';
import { expectProblem } from '../support/expect-problem.js';
import { startTestApp } from '../support/test-app.js';
import { testConfig } from '../support/test-config.js';
import { useTestDatabase } from './support/test-database.js';

describe('API database connection', () => {
  const database = useTestDatabase();
  let app: NestExpressApplication;

  beforeEach(async () => {
    app = await startTestApp(testConfig({ DATABASE_URL: database.runtimeUrl }));
  });

  afterEach(async () => {
    await app.close();
  });

  const getReady = () => request(app.getHttpServer()).get('/api/health/ready');

  /** Connections of the API to this database. The other tests of this file do not open any. */
  async function openConnections(): Promise<number> {
    const { rows } = await database.asOwner({}, (client) =>
      client.query<{ count: number }>(
        `SELECT count(*)::int AS count FROM pg_stat_activity
          WHERE datname = current_database() AND usename = 'app_runtime'`,
      ),
    );
    return rows[0]?.count ?? 0;
  }

  it('answers 200 ready, exactly as the shared contract (ADR 0015)', async () => {
    const response = await getReady();

    expect(response.status).toBe(200);
    expect(readinessResponseSchema.strict().parse(response.body)).toEqual({ status: 'ready' });
  });

  it('connects as app_runtime, which Row-Level Security applies to (ADR 0009)', async () => {
    const { client } = app.get(PrismaService);

    expect(await client.$queryRaw`SELECT current_user::text AS role`).toEqual([
      { role: 'app_runtime' },
    ]);
  });

  it('opens at most DATABASE_POOL_SIZE connections', async () => {
    const limited = await startTestApp(
      testConfig({ DATABASE_URL: database.runtimeUrl, DATABASE_POOL_SIZE: '2' }),
    );
    const { client } = limited.get(PrismaService);

    // Each query holds its connection long enough for the five to overlap.
    await Promise.all(
      Array.from({ length: 5 }, () => client.$queryRaw`SELECT 1 AS done FROM pg_sleep(0.2)`),
    );

    expect(await openConnections()).toBe(2);
    await limited.close();
  });

  it('becomes ready again after an outage, without a restart', async () => {
    const warnings = vi.spyOn(Logger.prototype, 'warn').mockReturnValue(undefined);
    expect((await getReady()).status).toBe(200);

    await database.interrupt();
    expectProblem(await getReady(), 503, 'SERVICE_UNAVAILABLE');

    await database.restore();
    expect((await getReady()).status).toBe(200);

    const lines = warnings.mock.calls.map(([line]) => String(line));
    expect(lines).toContainEqual(expect.stringMatching(/^The database is not ready: /));
    // The connection of the pool may be found dead before the probe, or by it.
    for (const line of lines) {
      expect(line).toMatch(/^(The database is not ready|Idle database connection lost): /);
    }
  });

  it('logs a lost idle connection out of the request that opened it (ADR 0020)', async () => {
    const requestContext = app.get(RequestContext);
    const warnings: { message: string; requestId: string | undefined }[] = [];
    vi.spyOn(Logger.prototype, 'warn').mockImplementation((message) => {
      warnings.push({ message: String(message), requestId: requestContext.current()?.requestId });
    });
    // A request opens the connection, which then waits in the pool.
    expect((await getReady()).status).toBe(200);

    await database.interrupt();
    await vi.waitFor(() => {
      expect(warnings.map(({ message }) => message)).toContain(
        'Idle database connection lost: DatabaseError (57P01)',
      );
    });
    await database.restore();

    for (const warning of warnings) {
      expect(warning.requestId).toBeUndefined();
    }
  });

  it('describes a real PostgreSQL error by its SQLSTATE, without the rejected value', async () => {
    const { client } = app.get(PrismaService);

    const error: unknown = await client.$queryRaw`SELECT ${'label-SENTINEL'}::uuid`.catch(
      (reason: unknown) => reason,
    );

    // Guards the test itself: the message does hold the value.
    expect((error as Error).message).toContain('label-SENTINEL');
    expect(describeError(error).summary).toBe('PrismaClientKnownRequestError (P2010, 22P02)');
    expect(JSON.stringify(describeError(error))).not.toContain('SENTINEL');
  });

  it('keeps the database until the last requests are done, then closes every connection', async () => {
    await getReady();
    expect(await openConnections()).toBe(1);

    // A request that ends while the HTTP server closes. Disconnecting before that point would
    // make Prisma reconnect for it, and nobody would close that connection.
    const { client } = app.get(PrismaService);
    const adapter = app.getHttpAdapter();
    const closeServer = adapter.close.bind(adapter);
    const lastQuery = vi.fn(() => client.$queryRaw`SELECT 1`);
    vi.spyOn(adapter, 'close').mockImplementation(async () => {
      await lastQuery();
      await closeServer();
    });
    await app.close();

    expect(lastQuery).toHaveBeenCalledOnce();
    // PostgreSQL forgets a connection shortly after the client closed it.
    await vi.waitFor(async () => {
      expect(await openConnections()).toBe(0);
    });
  });
});
