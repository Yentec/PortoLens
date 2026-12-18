import type { ExecutionContext } from '@nestjs/common';
import { firstValueFrom, of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { RequestContext } from '../application/request-context.js';
import type { IdempotencyStore } from '../infrastructure/idempotency-store.js';
import { IdempotencyInterceptor } from './idempotency.interceptor.js';

/** The rest is tested on a real database, in test/integration/idempotency.int.spec.ts. */
describe('IdempotencyInterceptor', () => {
  it.each([
    [200, true],
    [201, true],
    [204, true],
    [302, false],
    [404, false],
  ])('stores a response of status %i: %s', async (statusCode, stored) => {
    const requestContext = new RequestContext();
    const save = vi.fn(() => Promise.resolve());
    const store = {
      lock: () => Promise.resolve(true),
      find: () => Promise.resolve(undefined),
      save,
    } as unknown as IdempotencyStore;
    const request = {
      method: 'POST',
      originalUrl: '/api/probe',
      headers: { 'idempotency-key': '"8e03978e-40d5-43e8-bc93-6894a57f9324"' },
      body: {},
    };
    const context = {
      switchToHttp: () => ({ getRequest: () => request, getResponse: () => ({ statusCode }) }),
    } as unknown as ExecutionContext;
    const tenant = { workspaceId: 'workspace-a', userId: 'user-a' };

    const answer = await requestContext.run({ requestId: 'request-a', tenant }, () =>
      firstValueFrom(
        new IdempotencyInterceptor(store, requestContext).intercept(context, {
          handle: () => of('answer'),
        }),
      ),
    );

    expect(answer).toBe('answer');
    expect(save).toHaveBeenCalledTimes(stored ? 1 : 0);
  });
});
