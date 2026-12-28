import type { ExecutionContext } from '@nestjs/common';
import { firstValueFrom, of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { RequestContext, type Tenant } from '../application/request-context.js';
import { UnitOfWork, type UnitOfWorkOptions } from '../application/unit-of-work.js';
import { UnitOfWorkInterceptor } from './unit-of-work.interceptor.js';

/** Only records how it is opened; the real one is tested in test/integration. */
class RecordingUnitOfWork extends UnitOfWork {
  readonly opened: (UnitOfWorkOptions | undefined)[] = [];

  run<T>(work: () => Promise<T>, options?: UnitOfWorkOptions): Promise<T> {
    this.opened.push(options);
    return work();
  }

  readAsUser<T>(): Promise<T> {
    throw new Error('The interceptor never opens this one.');
  }
}

describe('UnitOfWorkInterceptor', () => {
  async function intercept(method: string, tenant?: Tenant) {
    const requestContext = new RequestContext();
    const unitOfWork = new RecordingUnitOfWork();
    const interceptor = new UnitOfWorkInterceptor(unitOfWork, requestContext);
    const context = {
      switchToHttp: () => ({ getRequest: () => ({ method }) }),
    } as unknown as ExecutionContext;
    const handle = vi.fn(() => of('answer'));

    const answer = await requestContext.run({ requestId: 'request-a', tenant }, () =>
      firstValueFrom(interceptor.intercept(context, { handle })),
    );

    expect(handle).toHaveBeenCalledOnce();
    return { answer, opened: unitOfWork.opened };
  }

  const tenant = { workspaceId: 'workspace-a', userId: 'user-a' };

  it.each([
    ['GET', true],
    ['HEAD', true],
    ['POST', false],
    ['PUT', false],
    ['PATCH', false],
    ['DELETE', false],
  ])('runs a %s in one unit of work, read-only: %s', async (method, readOnly) => {
    expect(await intercept(method, tenant)).toEqual({ answer: 'answer', opened: [{ readOnly }] });
  });

  it('opens no unit of work for a request without a tenant', async () => {
    expect(await intercept('POST')).toEqual({ answer: 'answer', opened: [] });
  });
});
