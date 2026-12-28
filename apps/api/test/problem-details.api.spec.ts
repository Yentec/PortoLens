import { Logger } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { expectProblem } from './support/expect-problem.js';
import { fromWebApp } from './support/from-web-app.js';
import { startTestApp } from './support/test-app.js';

const BODY_LIMIT_IN_BYTES = 100 * 1024;

/** A JSON body of exactly `bytes` bytes. */
function jsonOfSize(bytes: number): string {
  return JSON.stringify({ text: 'x'.repeat(bytes - JSON.stringify({ text: '' }).length) });
}

describe('Problem Details (ADR 0019)', () => {
  let app: NestExpressApplication;
  const logError = vi.fn<(...args: unknown[]) => void>();

  beforeAll(async () => {
    app = await startTestApp();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    logError.mockReset();
    vi.spyOn(Logger.prototype, 'error').mockImplementation(logError);
  });

  it('answers 404 NOT_FOUND on an unknown route, without echoing the path', async () => {
    const response = await request(app.getHttpServer()).get('/api/unknown-SENTINEL');

    expectProblem(response, 404, 'NOT_FOUND');
    expect(response.text).not.toContain('SENTINEL');
    expect(logError).not.toHaveBeenCalled();
  });

  it('answers 400 MALFORMED_REQUEST to an invalid percent-encoding in the path', async () => {
    const response = await request(app.getHttpServer()).get('/api/probe/items/%FF');

    expectProblem(response, 400, 'MALFORMED_REQUEST');
  });

  it('answers 422 with the code and params of a business rule', async () => {
    const response = await request(app.getHttpServer()).get('/api/probe/domain-error');

    expectProblem(response, 422, 'MONEY_SCALE_EXCEEDED');
    expect(response.body).toHaveProperty('params', { scale: 2 });
    expect(logError).not.toHaveBeenCalled();
  });

  it.each(['unexpected-error', 'unmapped-http-exception', 'unlisted-domain-error'])(
    'answers 500 INTERNAL_ERROR and logs a bug (%s)',
    async (route) => {
      const response = await request(app.getHttpServer()).get(`/api/probe/${route}`);

      expectProblem(response, 500, 'INTERNAL_ERROR');
      expect(response.text).not.toContain('SENTINEL');
      expect(logError).toHaveBeenCalledOnce();
    },
  );

  it('logs where an unexpected error was thrown, never its message, detail or cause (ADR 0013)', async () => {
    await request(app.getHttpServer()).get('/api/probe/unexpected-error');

    const logged = logError.mock.calls.flat();
    // Strings only: the logger would print every property of an error object.
    expect(logged.every((argument) => typeof argument === 'string')).toBe(true);
    expect(logged.join('\n')).toContain('Unexpected error: Error');
    expect(logged.join('\n')).toContain('probe.module.ts');
    expect(logged.join('\n')).not.toContain('SENTINEL');
  });

  it('ends a response that has already started instead of leaving it open', async () => {
    const response = await request(app.getHttpServer()).get('/api/probe/error-after-headers');

    expect(response.status).toBe(200);
    expect(response.text).toBe('partial');
    expect(logError).toHaveBeenCalledOnce();
  });

  describe('request body', () => {
    const postBody = (contentType: string, body: string) =>
      fromWebApp(app).post('/api/probe/body').set('Content-Type', contentType).send(body);

    it('answers 400 MALFORMED_REQUEST to invalid JSON, without echoing it', async () => {
      const response = await postBody('application/json', '{"label": SENTINEL');

      expectProblem(response, 400, 'MALFORMED_REQUEST');
      expect(response.text).not.toContain('SENTINEL');
    });

    it('accepts a body of exactly 100 kB and answers 413 one byte above', async () => {
      const accepted = await postBody('application/json', jsonOfSize(BODY_LIMIT_IN_BYTES));
      const rejected = await postBody('application/json', jsonOfSize(BODY_LIMIT_IN_BYTES + 1));

      expect(accepted.status).toBe(201);
      expect(accepted.body).toEqual({ length: BODY_LIMIT_IN_BYTES });
      expectProblem(rejected, 413, 'PAYLOAD_TOO_LARGE');
    });

    it('answers 415 UNSUPPORTED_MEDIA_TYPE to JSON in an unsupported charset', async () => {
      const response = await postBody('application/json; charset=latin1', '{"a":1}');

      expectProblem(response, 415, 'UNSUPPORTED_MEDIA_TYPE');
    });

    it.each([
      ['application/x-www-form-urlencoded', 'amount=-10.00'],
      ['text/plain', '{"amount":"-10.00"}'],
    ])('does not read %s, which a cross-site form can send', async (contentType, body) => {
      const response = await postBody(contentType, body);

      // Unread, the body is missing: the route expects an object (ADR 0022).
      expectProblem(response, 400, 'VALIDATION_FAILED');
      expect(response.body).toMatchObject({ errors: [{ path: [], code: 'invalid_type' }] });
    });
  });
});
