import { Logger } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request, { type Response } from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { fromWebApp } from './support/from-web-app.js';
import { startTestApp } from './support/test-app.js';

describe('Security headers (ADR 0025)', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    app = await startTestApp();
  });

  beforeEach(() => {
    // The bug of the probe route is logged on purpose.
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });

  afterAll(async () => {
    await app.close();
  });

  const get = (path: string) => request(app.getHttpServer()).get(path);

  // Each one leaves the API at a different point of the request.
  const responses: [string, number, () => Promise<Response>][] = [
    ['a success', 200, async () => get('/api/health')],
    ['an unknown route', 404, async () => get('/api/unknown')],
    [
      'an unreadable body',
      400,
      async () =>
        fromWebApp(app).post('/api/probe/body').set('Content-Type', 'application/json').send('{'),
    ],
    ['a bug', 500, async () => get('/api/probe/unexpected-error')],
  ];

  it.each(responses)('protects the response to %s (%i)', async (_label, status, send) => {
    const response = await send();

    expect(response.status).toBe(status);
    expect(response.headers).toMatchObject({
      'content-security-policy': "default-src 'none';frame-ancestors 'none'",
      'cross-origin-resource-policy': 'same-origin',
      'referrer-policy': 'no-referrer',
      'strict-transport-security': 'max-age=31536000; includeSubDomains',
      'x-content-type-options': 'nosniff',
      'x-frame-options': 'DENY',
    });
  });

  it.each(responses)('keeps %s (%i) out of every cache', async (_label, _status, send) => {
    const { headers } = await send();

    expect(headers['cache-control']).toBe('no-store');
    // Nothing to revalidate, and If-Match (ADR 0011) must only ever see the version of an entity.
    expect(headers).not.toHaveProperty('etag');
  });

  it.each(responses)('does not name the framework in %s (%i)', async (_label, _status, send) => {
    const { headers } = await send();

    expect(headers).not.toHaveProperty('x-powered-by');
  });
});
