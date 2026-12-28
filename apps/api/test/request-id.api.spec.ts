import { Logger } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { expectProblem } from './support/expect-problem.js';
import { fromWebApp } from './support/from-web-app.js';
import { startTestApp } from './support/test-app.js';

const UUID_V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('Request identifier (ADR 0020)', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    app = await startTestApp();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    // The bug case is logged on purpose: keep the test output clean.
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });

  it('identifies every response with a new UUIDv7 in X-Request-Id', async () => {
    const first = await request(app.getHttpServer()).get('/api/health');
    const second = await request(app.getHttpServer()).get('/api/health');

    expect(first.headers['x-request-id']).toMatch(UUID_V7);
    expect(second.headers['x-request-id']).toMatch(UUID_V7);
    expect(second.headers['x-request-id']).not.toBe(first.headers['x-request-id']);
  });

  it('ignores the identifier sent by the client', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/health')
      .set('X-Request-Id', '0193c4f2-7a1e-7c3d-9f00-2b8e5a6d4c10');

    expect(response.headers['x-request-id']).toMatch(UUID_V7);
    expect(response.headers['x-request-id']).not.toBe('0193c4f2-7a1e-7c3d-9f00-2b8e5a6d4c10');
  });

  it('gives the request its own identifier everywhere, even with others running', async () => {
    const responses = await Promise.all(
      Array.from({ length: 30 }, (_, index) =>
        request(app.getHttpServer()).get(`/api/probe/request-id/${(index * 7) % 20}`),
      ),
    );

    for (const response of responses) {
      const requestId = response.headers['x-request-id'];
      expect(response.body).toEqual({ before: requestId, after: requestId });
    }
    expect(new Set(responses.map((response) => response.headers['x-request-id'])).size).toBe(30);
  });

  // Each of these fails at a different point: router, body parser, controller, filter.
  it.each([
    ['an unknown route', () => request(app.getHttpServer()).get('/api/unknown'), 404, 'NOT_FOUND'],
    [
      'an unreadable body',
      () =>
        fromWebApp(app)
          .post('/api/probe/body')
          .set('Content-Type', 'application/json')
          .send('{"a":'),
      400,
      'MALFORMED_REQUEST',
    ],
    [
      'a body over the limit',
      () =>
        fromWebApp(app)
          .post('/api/probe/body')
          .send({ text: 'x'.repeat(200 * 1024) }),
      413,
      'PAYLOAD_TOO_LARGE',
    ],
    [
      'a business rule',
      () => request(app.getHttpServer()).get('/api/probe/domain-error'),
      422,
      'MONEY_SCALE_EXCEEDED',
    ],
    [
      'a bug',
      () => request(app.getHttpServer()).get('/api/probe/unexpected-error'),
      500,
      'INTERNAL_ERROR',
    ],
  ] as const)(
    'puts the identifier of the header in the error body, for %s',
    async (_label, send, status, code) => {
      const response = await send();

      expect(response.headers['x-request-id']).toMatch(UUID_V7);
      expectProblem(response, status, code);
    },
  );
});
