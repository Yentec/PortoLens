import { afterEach, describe, expect, it } from 'vitest';

import {
  type SilentPostgres,
  startSilentPostgres,
} from '../../../../test/support/silent-postgres.js';
import { testConfig } from '../../../../test/support/test-config.js';
import { RequestContext } from '../application/request-context.js';
import { PrismaService } from './prisma.service.js';

// Real timeouts, on a server that stays silent. The other behaviours need a real database
// (test/integration/database.int.spec.ts).
describe('PrismaService', () => {
  let postgres: SilentPostgres;
  let prisma: PrismaService;

  async function connectTo(login: 'silent' | 'accepted'): Promise<void> {
    postgres = await startSilentPostgres({ login });
    prisma = new PrismaService(
      testConfig({ DATABASE_URL: postgres.url, DATABASE_POOL_SIZE: '1' }),
      new RequestContext(),
    );
  }

  afterEach(async () => {
    await postgres.close();
    await prisma.onApplicationShutdown();
  });

  it('gives up on a connection that is not established after 2 s', async () => {
    await connectTo('silent');
    const start = performance.now();

    await expect(prisma.client.$queryRaw`SELECT 1`).rejects.toThrow('connection timeout');
    expect(performance.now() - start).toBeLessThan(3_000);
  });

  it('gives up on a query without an answer after 10 s, and frees its connection', async () => {
    await connectTo('accepted');
    const start = performance.now();

    await expect(prisma.client.$queryRaw`SELECT 1`).rejects.toThrow('Query read timeout');
    expect(performance.now() - start).toBeLessThan(11_000);

    // The pool holds one connection: the next query can only run if the first one was given up.
    const next = prisma.client.$queryRaw`SELECT 1`.catch(() => undefined);
    await expect.poll(() => postgres.connections()).toBe(2);
    await postgres.close();
    await next;
  });
});
