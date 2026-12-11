import { PrismaPg } from '@prisma/adapter-pg';
import { describe, expect, it } from 'vitest';
import { PrismaClient } from '../src/generated/prisma/client.js';

/**
 * Guards the Prisma toolchain: the client generated from prisma/schema.prisma exists and works with
 * the node-postgres driver adapter (Prisma 7 has no built-in driver). No database is needed:
 * creating and disconnecting a client never opens a connection.
 * The native Node.js import of the built client is checked by the API `postbuild` script.
 */
describe('Prisma client', () => {
  it('is generated and builds with the pg driver adapter without connecting', async () => {
    // Port 1 is unreachable on purpose: any connection attempt would fail the test.
    const adapter = new PrismaPg({
      connectionString: 'postgresql://nobody:unused@127.0.0.1:1/none',
    });

    const prisma = new PrismaClient({ adapter });

    // Not `instanceof PrismaClient`: the constructor returns a proxy, so `instanceof` is false
    // under Node.js and overflows the call stack under Vitest.
    expect(typeof prisma.$transaction).toBe('function');
    await expect(prisma.$disconnect()).resolves.toBeUndefined();
  });
});
