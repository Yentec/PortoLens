import { Logger } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { expectProblem } from './support/expect-problem.js';
import { type SilentPostgres, startSilentPostgres } from './support/silent-postgres.js';
import { startTestApp } from './support/test-app.js';
import { testConfig } from './support/test-config.js';

// Outages only: the nominal case needs a database (test/integration/database.int.spec.ts).
describe('GET /api/health/ready without a working database', () => {
  let app: NestExpressApplication;
  let postgres: SilentPostgres | undefined;
  const logWarning = vi.fn<(...args: unknown[]) => void>();
  const logError = vi.fn<(...args: unknown[]) => void>();

  beforeEach(() => {
    logWarning.mockReset();
    logError.mockReset();
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(logWarning);
    vi.spyOn(Logger.prototype, 'error').mockImplementation(logError);
  });

  afterEach(async () => {
    // The server first: closing its sockets ends the queries that the pool still waits for.
    await postgres?.close();
    postgres = undefined;
    await app.close();
  });

  const getReady = () => request(app.getHttpServer()).get('/api/health/ready');

  async function startWithSilentPostgres(login: 'silent' | 'accepted'): Promise<SilentPostgres> {
    postgres = await startSilentPostgres({ login });
    app = await startTestApp(testConfig({ DATABASE_URL: postgres.url }));
    return postgres;
  }

  it('starts without a database, answers 503 and stays alive', async () => {
    app = await startTestApp();

    expectProblem(await getReady(), 503, 'SERVICE_UNAVAILABLE');
    expect((await request(app.getHttpServer()).get('/api/health')).status).toBe(200);
  });

  it('logs the outage once as a warning, not as a bug', async () => {
    app = await startTestApp();

    await getReady();

    expect(logWarning).toHaveBeenCalledOnce();
    expect(logWarning.mock.calls[0]?.[0]).toMatch(/^The database is not ready: /);
    expect(logError).not.toHaveBeenCalled();
  });

  it('gives up on a server that never accepts the login', async () => {
    await startWithSilentPostgres('silent');
    const start = performance.now();

    expectProblem(await getReady(), 503, 'SERVICE_UNAVAILABLE');
    expect(performance.now() - start).toBeLessThan(4_000);
  });

  it('gives up on a query that is never answered', async () => {
    await startWithSilentPostgres('accepted');
    const start = performance.now();

    expectProblem(await getReady(), 503, 'SERVICE_UNAVAILABLE');
    expect(performance.now() - start).toBeLessThan(4_000);
  });

  it('uses one connection and one log line however many calls it receives', async () => {
    const server = await startWithSilentPostgres('accepted');

    const simultaneous = await Promise.all(Array.from({ length: 20 }, () => getReady()));
    expect(logWarning).toHaveBeenCalledOnce();

    // The query of the first check is still waiting: the next check must reuse it.
    const next = await getReady();

    for (const response of [...simultaneous, next]) {
      expectProblem(response, 503, 'SERVICE_UNAVAILABLE');
    }
    expect(server.connections()).toBe(1);
  });
});
