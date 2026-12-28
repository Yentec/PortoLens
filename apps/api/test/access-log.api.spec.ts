import { request as httpRequest } from 'node:http';
import type { AddressInfo } from 'node:net';

import { Logger } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';

import { RequestContext } from '../src/modules/platform/application/request-context.js';
import { fromWebApp } from './support/from-web-app.js';
import { startTestApp, TEST_LOG_LEVELS } from './support/test-app.js';

describe('Access log (ADR 0020)', () => {
  let app: NestExpressApplication;
  let accessLines: string[];
  /** Request identifier in force when each access line was written. */
  let lineRequestIds: (string | undefined)[];

  beforeAll(async () => {
    app = await startTestApp();
    await app.listen(0, '127.0.0.1');
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    accessLines = [];
    lineRequestIds = [];
    const requestContext = app.get(RequestContext);
    vi.spyOn(Logger.prototype, 'log').mockImplementation(function (this: Logger, message) {
      if (this.context === 'Http') {
        accessLines.push(String(message));
        lineRequestIds.push(requestContext.current()?.requestId);
      }
    });
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });

  /** The line comes once the response is closed, just after the client received it. */
  async function nextAccessLine(): Promise<string> {
    await vi.waitFor(() => {
      expect(accessLines).toHaveLength(1);
    });
    return accessLines[0] ?? '';
  }

  it('writes the route template, never the path or the query string received', async () => {
    await request(app.getHttpServer()).get('/api/probe/items/label-SENTINEL?search=SENTINEL');

    const line = await nextAccessLine();
    expect(line).toMatch(/^GET \/api\/probe\/items\/:id 200 \d+ ms$/);
    expect(line).not.toContain('SENTINEL');
  });

  it('writes an unknown path as such, whatever the client typed', async () => {
    await request(app.getHttpServer()).get('/api/label-SENTINEL');

    expect(await nextAccessLine()).toMatch(/^GET \(unknown route\) 404 \d+ ms$/);
  });

  it('writes a request rejected before routing', async () => {
    await fromWebApp(app)
      .post('/api/probe/body')
      .set('Content-Type', 'application/json')
      .send('{"label": SENTINEL');

    expect(await nextAccessLine()).toMatch(/^POST \(not routed\) 400 \d+ ms$/);
  });

  it('writes errors with their status', async () => {
    await request(app.getHttpServer()).get('/api/probe/unexpected-error');

    expect(await nextAccessLine()).toMatch(/^GET \/api\/probe\/unexpected-error 500 \d+ ms$/);
  });

  it('writes nothing for the health probes, called every few seconds', async () => {
    const warnings = vi.spyOn(Logger.prototype, 'warn').mockReturnValue(undefined);
    await request(app.getHttpServer()).get('/api/health');
    await request(app.getHttpServer()).get('/api/health/ready');
    await request(app.getHttpServer()).get('/api/probe/items/1');

    // The probe line is the only one: the two health requests came first.
    expect(await nextAccessLine()).toMatch(/^GET \/api\/probe\/items\/:id 200/);
    // A probe that fails is not silent for all that: this API has no database.
    expect(warnings).toHaveBeenCalledOnce();
  });

  it('writes "aborted" when the client leaves, still within its request', async () => {
    const { port } = app.getHttpServer().address() as AddressInfo;
    const slow = httpRequest({ port, host: '127.0.0.1', path: '/api/probe/request-id/300' });
    slow.on('error', () => undefined);
    slow.end();
    setTimeout(() => slow.destroy(), 50);

    expect(await nextAccessLine()).toMatch(/^GET \/api\/probe\/request-id\/:delay aborted \d+ ms$/);
    // Node.js has already left the request when it reports the closed connection.
    expect(lineRequestIds[0]).toBeDefined();
  });

  it('carries the identifier of its request, as every line does', async () => {
    // The real logger this time, down to what it writes.
    vi.restoreAllMocks();
    Logger.overrideLogger([...TEST_LOG_LEVELS, 'log']);
    onTestFinished(() => {
      Logger.overrideLogger(TEST_LOG_LEVELS);
    });
    const written: string[] = [];
    vi.spyOn(process.stdout, 'write').mockImplementation((chunk) => {
      written.push(String(chunk));
      return true;
    });

    const response = await request(app.getHttpServer()).get('/api/probe/items/1');

    await vi.waitFor(() => {
      expect(written.join('')).toContain('GET /api/probe/items/:id 200');
    });
    const line = written.find((chunk) => chunk.includes('GET /api/probe/items/:id'));
    expect(line).toContain(String(response.headers['x-request-id']));
  });
});
