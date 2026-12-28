import { Logger } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { expectProblem } from './support/expect-problem.js';
import { fromWebApp } from './support/from-web-app.js';
import { sessionCookie } from './support/session-cookie.js';
import { startTestApp } from './support/test-app.js';
import { testConfig } from './support/test-config.js';

/** What Express keeps of the routes that NestJS declares. */
interface ExpressRouter {
  readonly router: {
    readonly stack: readonly {
      readonly route?: {
        readonly path: string;
        readonly methods: Readonly<Record<string, boolean>>;
      };
    }[];
  };
}

// Without a database: valid sessions are in test/integration/guards.int.spec.ts.
describe('guards of the API (ADR 0034)', () => {
  const config = testConfig();
  let app: NestExpressApplication;
  const logged: string[] = [];

  beforeAll(async () => {
    app = await startTestApp(config);
  });

  beforeEach(() => {
    logged.length = 0;
    const log = (line: unknown) => {
      logged.push(String(line));
    };
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(log);
    vi.spyOn(Logger.prototype, 'error').mockImplementation(log);
  });

  afterAll(async () => {
    await app.close();
  });

  const getSession = (cookie?: string) => {
    const get = request(app.getHttpServer()).get('/api/probe/session');
    return cookie === undefined ? get : get.set('Cookie', cookie);
  };

  /** `METHOD /path` of every route of the application, without the probes of the tests. */
  function routes(): { method: string; path: string }[] {
    const { router } = app.getHttpAdapter().getInstance() as ExpressRouter;
    return router.stack
      .flatMap(({ route }) =>
        route === undefined
          ? []
          : Object.keys(route.methods).map((method) => ({ method, path: route.path })),
      )
      .filter(({ path }) => !path.startsWith('/api/probe') && path !== '*path');
  }

  it('every route requires a session, except these', async () => {
    const open: string[] = [];
    for (const { method, path } of routes()) {
      const url = path.replace(/:\w+/g, 'any');
      const response = await fromWebApp(app)[method as 'get'](url);
      if (response.status !== 401) {
        open.push(`${method.toUpperCase()} ${path}`);
      }
    }

    // A route that joins this list answers people who are not signed in: is it on purpose?
    expect(open.sort()).toEqual([
      'GET /api/health',
      'GET /api/health/ready',
      'POST /api/v1/auth/forgot-password',
      'POST /api/v1/auth/reset-password',
      'POST /api/v1/auth/sign-in',
      'POST /api/v1/auth/sign-out',
      'POST /api/v1/auth/sign-up',
      'POST /api/v1/auth/verify-email',
    ]);
  });

  it('a route that declares nothing answers 401 without a session', async () => {
    expectProblem(await getSession(), 401, 'UNAUTHENTICATED');
  });

  it('a cookie that is not signed by us is refused without asking the database', async () => {
    const response = await getSession(sessionCookie('any', 'another secret'));

    expectProblem(response, 401, 'UNAUTHENTICATED');
    expect(logged).toEqual([]);
  });

  it('a database outage answers 503: the user must not believe that they are signed out', async () => {
    const response = await getSession(sessionCookie('any', config.auth.secret));

    expectProblem(response, 503, 'SERVICE_UNAVAILABLE');
    expect(response.headers).not.toHaveProperty('set-cookie');
  });

  it.each(['0193c4f2-7a1e-7c3d-9f00-2b8e5a6d4c10', 'not-a-uuid'])(
    'the session comes before the workspace: %s answers 401 without one',
    async (workspaceId) => {
      const response = await request(app.getHttpServer()).get(
        `/api/probe/workspaces/${workspaceId}`,
      );

      expectProblem(response, 401, 'UNAUTHENTICATED');
    },
  );

  it('a public route of a workspace is a bug: it answers 500, never data', async () => {
    const response = await request(app.getHttpServer()).get(
      '/api/probe/workspaces/0193c4f2-7a1e-7c3d-9f00-2b8e5a6d4c10/public',
    );

    expectProblem(response, 500, 'INTERNAL_ERROR');
    expect(logged[0]).toContain('NoUserError');
  });

  it('a route that does not exist answers 404 rather than 401', async () => {
    const response = await request(app.getHttpServer()).get('/api/v1/nothing');

    expectProblem(response, 404, 'NOT_FOUND');
  });

  it('the rate limit comes first: a refused request does not look for a session', async () => {
    const limited = await startTestApp(testConfig({ RATE_LIMIT_PER_MINUTE: '1' }));
    try {
      const get = () => request(limited.getHttpServer()).get('/api/probe/session');

      expectProblem(await get(), 401, 'UNAUTHENTICATED');
      expectProblem(await get(), 429, 'RATE_LIMITED');
    } finally {
      await limited.close();
    }
  });
});
