import { Logger } from '@nestjs/common';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';

import { testConfig } from '../../../../test/support/test-config.js';
import { NoUnitOfWorkError } from '../application/current-transaction.js';
import { DatabaseUnavailableError } from '../application/database-unavailable.error.js';
import { NoTenantError, NoUserError, RequestContext } from '../application/request-context.js';
import { PrismaService } from './prisma.service.js';
import { PrismaUnitOfWork } from './prisma-unit-of-work.js';

/** What the database rules need is checked in test/integration/unit-of-work.int.spec.ts. */
describe('PrismaUnitOfWork without a database', () => {
  const requestContext = new RequestContext();
  // Unreachable database: every connection is refused at once.
  const prisma = new PrismaService(testConfig(), requestContext);
  const unitOfWork = new PrismaUnitOfWork(prisma, requestContext);
  const tenant = { workspaceId: 'workspace-a', userId: 'user-a' };

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await prisma.client.$disconnect();
  });

  it('gives no transaction outside of a unit of work, instead of querying without a tenant', () => {
    expect(() => unitOfWork.client).toThrow(NoUnitOfWorkError);
  });

  it('refuses a request that acts in no workspace, before any connection', async () => {
    const work = vi.fn(() => Promise.resolve());

    const running = requestContext.run({ requestId: 'request-a' }, () => unitOfWork.run(work));

    await expect(running).rejects.toThrow(NoTenantError);
    expect(work).not.toHaveBeenCalled();
  });

  it('refuses to read for a user when nobody is signed in, before any connection', async () => {
    const work = vi.fn(() => Promise.resolve());

    const running = requestContext.run({ requestId: 'request-a' }, () =>
      unitOfWork.readAsUser(work),
    );

    await expect(running).rejects.toThrow(NoUserError);
    expect(work).not.toHaveBeenCalled();
  });

  it('answers that the database is unavailable when no transaction can be opened', async () => {
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const work = vi.fn(() => Promise.resolve());

    const running = requestContext.run({ requestId: 'request-a', tenant }, () =>
      unitOfWork.run(work),
    );

    await expect(running).rejects.toThrow(DatabaseUnavailableError);
    expect(work).not.toHaveBeenCalled();
    // Logged where it is detected (problem.ts), by its codes only. P1001: server unreachable.
    expect(warn).toHaveBeenCalledExactlyOnceWith(
      'No transaction could be opened: PrismaClientKnownRequestError (P1001)',
    );
  });
});
