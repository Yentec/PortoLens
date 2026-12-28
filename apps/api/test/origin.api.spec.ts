import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { expectProblem } from './support/expect-problem.js';
import { startTestApp } from './support/test-app.js';
import { testConfig } from './support/test-config.js';

const APP_ORIGIN = 'https://app.example.test';

describe('origin of the writes (ADR 0034)', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    app = await startTestApp(testConfig({ APP_ORIGIN }));
  });

  afterAll(async () => {
    await app.close();
  });

  const signOut = () => request(app.getHttpServer()).post('/api/v1/auth/sign-out');

  it('accepts a write that comes from the web application', async () => {
    const response = await signOut().set('Origin', APP_ORIGIN);

    expect(response.status).toBe(204);
  });

  it('refuses a write that does not tell where it comes from', async () => {
    const response = await signOut();

    expectProblem(response, 403, 'ORIGIN_NOT_ALLOWED');
    expect(response.headers).not.toHaveProperty('set-cookie');
  });

  it.each([
    ['another site', 'https://evil.example.test'],
    ['a page without an origin of its own, such as a sandboxed frame', 'null'],
    ['the same host over HTTP', 'http://app.example.test'],
    ['the same host on another port', 'https://app.example.test:8443'],
    ['a subdomain', 'https://sub.app.example.test'],
    ['a host that starts like ours', 'https://app.example.test.evil.example'],
    ['a host that ends like ours', 'https://evil-app.example.test'],
    ['several origins, ours included', `${APP_ORIGIN}, https://evil.example.test`],
  ])('refuses a write that comes from %s', async (_label, origin) => {
    const response = await signOut().set('Origin', origin);

    expectProblem(response, 403, 'ORIGIN_NOT_ALLOWED');
    expect(response.text).not.toContain(origin);
  });

  it.each(['post', 'put', 'patch', 'delete'] as const)(
    'checks every %s, before looking for its route',
    async (method) => {
      const send = () => request(app.getHttpServer())[method]('/api/v1/nothing');

      expectProblem(await send(), 403, 'ORIGIN_NOT_ALLOWED');
      expectProblem(await send().set('Origin', APP_ORIGIN), 404, 'NOT_FOUND');
    },
  );

  it.each([
    ['unreadable', '{"a":', 400],
    ['too large', JSON.stringify({ text: 'x'.repeat(200 * 1024) }), 413],
  ])('refuses a write before reading its body (%s)', async (_label, body, ownStatus) => {
    const send = (origin: string) =>
      request(app.getHttpServer())
        .post('/api/probe/body')
        .set('Origin', origin)
        .set('Content-Type', 'application/json')
        .send(body);

    expectProblem(await send('https://evil.example.test'), 403, 'ORIGIN_NOT_ALLOWED');
    expect((await send(APP_ORIGIN)).status).toBe(ownStatus);
  });

  it.each(['get', 'head'] as const)(
    'lets a %s through: it writes nothing, and a browser may send no origin',
    async (method) => {
      const response = await request(app.getHttpServer())[method]('/api/health');

      expect(response.status).toBe(200);
    },
  );

  it('gives no other site the right to read an answer', async () => {
    // What a browser asks before it sends JSON to another site: without a yes, it sends nothing.
    const preflight = await request(app.getHttpServer())
      .options('/api/v1/auth/sign-in')
      .set('Origin', 'https://evil.example.test')
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'content-type');

    expectProblem(preflight, 404, 'NOT_FOUND');
    const names = Object.keys(preflight.headers);
    expect(names.filter((name) => name.startsWith('access-control'))).toEqual([]);
  });
});
