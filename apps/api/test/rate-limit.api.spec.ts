import { Agent } from 'node:http';

import { Logger } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { v4 as uuidv4, v7 as uuidv7 } from 'uuid';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { expectProblem } from './support/expect-problem.js';
import { PROBE_TENANT_HEADER, probeTenantHeader } from './support/tenant-probe.controller.js';
import { startTestApp } from './support/test-app.js';
import { testConfig } from './support/test-config.js';

describe('Rate limit (ADR 0026)', () => {
  let app: NestExpressApplication;

  /** An application of its own for each test: the counters live in its memory. */
  async function startLimitedApp(
    requestsPerMinute: number,
    authenticationsPerMinute = 10_000,
  ): Promise<void> {
    app = await startTestApp(
      testConfig({
        RATE_LIMIT_PER_MINUTE: String(requestsPerMinute),
        AUTH_RATE_LIMIT_PER_MINUTE: String(authenticationsPerMinute),
      }),
    );
  }

  beforeEach(() => {
    // The unreachable database of these tests is logged as an outage.
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  afterEach(async () => {
    vi.useRealTimers();
    await app.close();
  });

  const get = (path: string) => request(app.getHttpServer()).get(path);

  it('answers 429 RATE_LIMITED over the limit, and says when to try again', async () => {
    await startLimitedApp(2);

    expect((await get('/api/probe/items/1')).status).toBe(200);
    expect((await get('/api/probe/items/1')).status).toBe(200);
    const refused = await get('/api/probe/items/1');

    expectProblem(refused, 429, 'RATE_LIMITED');
    expect(refused.headers['retry-after']).toBe('60');
  });

  it('counts the requests of an address together, whatever the route', async () => {
    await startLimitedApp(2);

    await get('/api/probe/items/1');
    await get('/api/probe/request-id/0');

    expectProblem(await get('/api/probe/domain-error'), 429, 'RATE_LIMITED');
  });

  it('does not refuse an address for the requests of another one', async () => {
    await startLimitedApp(1);
    await get('/api/probe/items/1');
    expectProblem(await get('/api/probe/items/1'), 429, 'RATE_LIMITED');

    const other = await get('/api/probe/items/1').agent(new Agent({ localAddress: '127.0.0.2' }));

    expect(other.status).toBe(200);
  });

  it('ignores the address that a client claims to have', async () => {
    await startLimitedApp(1);
    await get('/api/probe/items/1').set('X-Forwarded-For', '203.0.113.1');

    const refused = await get('/api/probe/items/1').set('X-Forwarded-For', '203.0.113.2');

    expectProblem(refused, 429, 'RATE_LIMITED');
  });

  it('accepts the address again after a minute', async () => {
    // Only the date: the timers of the HTTP server keep running.
    vi.useFakeTimers({ toFake: ['Date'] });
    await startLimitedApp(1);
    await get('/api/probe/items/1');
    expect((await get('/api/probe/items/1')).status).toBe(429);

    vi.setSystemTime(Date.now() + 59_000);
    expect((await get('/api/probe/items/1')).status).toBe(429);

    vi.setSystemTime(Date.now() + 2_000);
    expect((await get('/api/probe/items/1')).status).toBe(200);
  });

  it.each([
    ['/api/health', 200],
    // The database of this test cannot be reached.
    ['/api/health/ready', 503],
  ])('never refuses the probe %s, nor counts it', async (path, status) => {
    await startLimitedApp(1);

    for (let call = 0; call < 3; call += 1) {
      expect((await get(path)).status).toBe(status);
    }

    expect((await get('/api/probe/items/1')).status).toBe(200);
  });

  describe('of authentication (ADR 0033)', () => {
    /** Refused by its schema (400), after the rate limit: these tests need no account. */
    const signIn = () => request(app.getHttpServer()).post('/api/v1/auth/sign-in').send({});

    it('refuses the attempts over its own limit, and says when to try again', async () => {
      await startLimitedApp(100, 2);

      expect((await signIn()).status).toBe(400);
      expect((await signIn()).status).toBe(400);
      const refused = await signIn();

      expectProblem(refused, 429, 'RATE_LIMITED');
      expect(refused.headers['retry-after']).toBe('60');
      expect(Object.keys(refused.headers).filter((name) => /-auth/i.test(name))).toEqual([]);
    });

    it('counts every route that tries a password or an emailed link together', async () => {
      const paths = ['sign-up', 'verify-email', 'forgot-password', 'reset-password', 'sign-in'];
      await startLimitedApp(100, paths.length);
      const post = (path: string) =>
        request(app.getHttpServer()).post(`/api/v1/auth/${path}`).send({});

      for (const path of paths) {
        expect((await post(path)).status).toBe(400);
      }
      for (const path of paths) {
        expectProblem(await post(path), 429, 'RATE_LIMITED');
      }
    });

    it('leaves the other routes to the address, sign-out included', async () => {
      await startLimitedApp(100, 1);
      await signIn();
      expectProblem(await signIn(), 429, 'RATE_LIMITED');

      expect((await get('/api/probe/items/1')).status).toBe(200);
      const signOut = await request(app.getHttpServer()).post('/api/v1/auth/sign-out');
      expect(signOut.status).toBe(204);
    });

    it('does not count the requests of the other routes', async () => {
      await startLimitedApp(100, 1);
      await get('/api/probe/items/1');
      await get('/api/probe/items/1');

      expect((await signIn()).status).toBe(400);
    });

    it('counts the attempts in the limit of every route too', async () => {
      await startLimitedApp(2, 100);
      await signIn();
      await signIn();

      expectProblem(await signIn(), 429, 'RATE_LIMITED');
      expectProblem(await get('/api/probe/items/1'), 429, 'RATE_LIMITED');
    });

    it('accepts the address again after a minute', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      await startLimitedApp(100, 1);
      await signIn();
      expect((await signIn()).status).toBe(429);

      vi.setSystemTime(Date.now() + 61_000);
      expect((await signIn()).status).toBe(400);
    });
  });

  it('refuses a request before opening its transaction', async () => {
    await startLimitedApp(1);
    const write = () =>
      request(app.getHttpServer())
        .post('/api/probe/tenant/audited-rename')
        .set(PROBE_TENANT_HEADER, probeTenantHeader({ workspaceId: uuidv7(), userId: uuidv7() }))
        .set('Idempotency-Key', `"${uuidv4()}"`)
        .send({ name: 'Renamed' });

    // The unreachable database shows which requests get as far as their transaction.
    expectProblem(await write(), 503, 'SERVICE_UNAVAILABLE');
    expectProblem(await write(), 429, 'RATE_LIMITED');
  });
});
