import { Logger } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { v7 as uuidv7 } from 'uuid';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import {
  CurrentTransaction,
  NoUnitOfWorkError,
} from '../../src/modules/platform/application/current-transaction.js';
import { DatabaseUnavailableError } from '../../src/modules/platform/application/database-unavailable.error.js';
import {
  describeError,
  sqlStateOf,
} from '../../src/modules/platform/application/describe-error.js';
import {
  RequestContext,
  type Tenant,
} from '../../src/modules/platform/application/request-context.js';
import {
  NestedUnitOfWorkError,
  TransactionAbortedError,
  UnitOfWork,
} from '../../src/modules/platform/application/unit-of-work.js';
import { PrismaService } from '../../src/modules/platform/infrastructure/prisma.service.js';
import { startTestApp } from '../support/test-app.js';
import { testConfig } from '../support/test-config.js';
import { useTestDatabase } from './support/test-database.js';

/** Unit of work on a real database, as app_runtime (ADR 0009, ADR 0015, ADR 0021). */
describe('unit of work', () => {
  const database = useTestDatabase();
  let app: NestExpressApplication;
  let unitOfWork: UnitOfWork;
  let transaction: CurrentTransaction;
  let requestContext: RequestContext;
  let prisma: PrismaService;

  beforeAll(async () => {
    // One connection: consecutive transactions necessarily reuse it.
    app = await startTestApp(
      testConfig({ DATABASE_URL: database.runtimeUrl, DATABASE_POOL_SIZE: '1' }),
    );
    unitOfWork = app.get(UnitOfWork);
    transaction = app.get(CurrentTransaction);
    requestContext = app.get(RequestContext);
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await app.close();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  /** A workspace of its own for each test: data is committed and stays until the end of the file. */
  async function createWorkspace(): Promise<Tenant> {
    const tenant = { workspaceId: uuidv7(), userId: uuidv7() };
    await database.asRuntime(tenant, (client) =>
      client.query(`INSERT INTO workspace (id, name, updated_at) VALUES ($1, 'Household', now())`, [
        tenant.workspaceId,
      ]),
    );
    return tenant;
  }

  async function workspaceName(tenant: Tenant): Promise<string | undefined> {
    const { rows } = await database.asRuntime(tenant, (client) =>
      client.query<{ name: string }>('SELECT name FROM workspace WHERE id = $1', [
        tenant.workspaceId,
      ]),
    );
    return rows[0]?.name;
  }

  /** Runs `work` as a request of `tenant` would, once the membership guard has identified it. */
  function inRequest<T>(tenant: Tenant | undefined, work: () => Promise<T>): Promise<T> {
    return requestContext.run({ requestId: uuidv7(), tenant }, work);
  }

  /** What Row-Level Security sees on the connection used. */
  interface Session {
    pid: number;
    workspace_id: string | null;
    user_id: string | null;
  }

  async function sessionOf(client: Pick<PrismaService['client'], '$queryRaw'>): Promise<Session> {
    const rows = await client.$queryRaw<Session[]>`
      SELECT pg_backend_pid() AS pid, app_workspace_id()::text AS workspace_id,
             app_user_id()::text AS user_id`;
    return rows[0] as Session;
  }

  it('acts for the tenant of the request: Row-Level Security shows its workspace only', async () => {
    const tenant = await createWorkspace();
    await createWorkspace(); // another one, which must stay invisible

    const seen = await inRequest(tenant, () =>
      unitOfWork.run(async () => ({
        session: await sessionOf(transaction.client),
        workspaces: await transaction.client.$queryRaw<{ id: string }[]>`
          SELECT id::text FROM workspace`,
      })),
    );

    expect(seen.session).toMatchObject({
      workspace_id: tenant.workspaceId,
      user_id: tenant.userId,
    });
    expect(seen.workspaces).toEqual([{ id: tenant.workspaceId }]);
  });

  it('commits the writes of the work', async () => {
    const tenant = await createWorkspace();

    await inRequest(tenant, () =>
      unitOfWork.run(async () => {
        await transaction.client.$executeRaw`UPDATE workspace SET name = 'Renamed'`;
      }),
    );

    expect(await workspaceName(tenant)).toBe('Renamed');
  });

  it('gives no transaction outside of a unit of work, even after one ran', async () => {
    const tenant = await createWorkspace();
    await inRequest(tenant, () => unitOfWork.run(() => Promise.resolve()));

    expect(() => transaction.client).toThrow(NoUnitOfWorkError);
    await inRequest(tenant, () => {
      expect(() => transaction.client).toThrow(NoUnitOfWorkError);
      return Promise.resolve();
    });
  });

  it('rolls everything back when the work fails, and rethrows its very error', async () => {
    const tenant = await createWorkspace();
    const failure = new Error('use case failed');

    const running = inRequest(tenant, () =>
      unitOfWork.run(async () => {
        await transaction.client.$executeRaw`UPDATE workspace SET name = 'Renamed'`;
        throw failure;
      }),
    );

    await expect(running).rejects.toBe(failure);
    expect(await workspaceName(tenant)).toBe('Household');
  });

  it('refuses to report success when the work caught the error of a failed statement', async () => {
    const tenant = await createWorkspace();

    const running = inRequest(tenant, () =>
      unitOfWork.run(async () => {
        await transaction.client.$executeRaw`UPDATE workspace SET name = 'Renamed'`;
        // Without the check, PostgreSQL would answer ROLLBACK to the COMMIT, silently.
        await transaction.client.$executeRaw`SELECT 1 / 0`.catch(() => undefined);
        return 'saved';
      }),
    );

    await expect(running).rejects.toThrow(TransactionAbortedError);
    expect(await workspaceName(tenant)).toBe('Household');
  });

  it('surfaces a deferred trigger that fails at COMMIT, described by its SQLSTATE only', async () => {
    const tenant = await createWorkspace();
    const operationId = uuidv7();

    // An operation without its entry: ledger_assert_operation rejects it at COMMIT (ADR 0010).
    const error: unknown = await inRequest(tenant, () =>
      unitOfWork.run(async () => {
        await transaction.client.$executeRaw`
          INSERT INTO operation (id, workspace_id, type, created_by, updated_by, updated_at)
          VALUES (${operationId}::uuid, ${tenant.workspaceId}::uuid, 'TRANSACTION',
                  ${tenant.userId}::uuid, ${tenant.userId}::uuid, now())`;
      }),
    ).catch((reason: unknown) => reason);

    // Guards the test itself: the message does hold the identifier of the operation.
    expect((error as Error).message).toContain(operationId);
    expect(describeError(error).summary).toBe('DriverAdapterError (23514)');
    expect(JSON.stringify(describeError(error))).not.toContain(operationId);
    const { rows } = await database.asRuntime(tenant, (client) =>
      client.query('SELECT id FROM operation WHERE id = $1', [operationId]),
    );
    expect(rows).toEqual([]);
  });

  it('never leaks the tenant into the next use of a pooled connection', async () => {
    const first = await createWorkspace();
    const second = await createWorkspace();

    const inFirst = await inRequest(first, () =>
      unitOfWork.run(() => sessionOf(transaction.client)),
    );
    const between = await sessionOf(prisma.client);
    const inSecond = await inRequest(second, () =>
      unitOfWork.run(() => sessionOf(transaction.client)),
    );

    // Guards the test itself: the same connection served all three.
    expect([between.pid, inSecond.pid]).toEqual([inFirst.pid, inFirst.pid]);
    expect(between).toMatchObject({ workspace_id: null, user_id: null });
    expect(inSecond).toMatchObject({ workspace_id: second.workspaceId, user_id: second.userId });
  });

  it('gives each unit of work running at the same time its own transaction', async () => {
    const tenants = await Promise.all([createWorkspace(), createWorkspace(), createWorkspace()]);

    const seen = await Promise.all(
      tenants.map((tenant) =>
        inRequest(tenant, () =>
          unitOfWork.run(async () => {
            await new Promise((resolve) => setTimeout(resolve, 10));
            return (await sessionOf(transaction.client)).workspace_id;
          }),
        ),
      ),
    );

    expect(seen).toEqual(tenants.map(({ workspaceId }) => workspaceId));
  });

  it('refuses a unit of work started inside another', async () => {
    const tenant = await createWorkspace();
    const inner = vi.fn(() => Promise.resolve());

    await inRequest(tenant, () =>
      unitOfWork.run(async () => {
        await expect(unitOfWork.run(inner)).rejects.toThrow(NestedUnitOfWorkError);
      }),
    );

    expect(inner).not.toHaveBeenCalled();
  });

  it('opens a READ COMMITTED transaction that may write, unless asked to read only', async () => {
    const tenant = await createWorkspace();
    const settingsOf = () =>
      transaction.client.$queryRaw<{ isolation: string; read_only: string }[]>`
        SELECT current_setting('transaction_isolation') AS isolation,
               current_setting('transaction_read_only') AS read_only`;

    const readWrite = await inRequest(tenant, () => unitOfWork.run(settingsOf));
    const readOnly = await inRequest(tenant, () => unitOfWork.run(settingsOf, { readOnly: true }));

    expect(readWrite).toEqual([{ isolation: 'read committed', read_only: 'off' }]);
    expect(readOnly).toEqual([{ isolation: 'read committed', read_only: 'on' }]);
  });

  it('refuses every write in a read-only unit of work', async () => {
    const tenant = await createWorkspace();

    const error: unknown = await inRequest(tenant, () =>
      unitOfWork.run(
        async () => {
          await transaction.client.$executeRaw`UPDATE workspace SET name = 'Renamed'`;
        },
        { readOnly: true },
      ),
    ).catch((reason: unknown) => reason);

    expect(sqlStateOf(error)).toBe('25006');
    expect(await workspaceName(tenant)).toBe('Household');
  });

  it('acts for the user alone, who sees their memberships and nothing of any workspace', async () => {
    const mine = await createWorkspace();
    const other = await createWorkspace();
    for (const tenant of [mine, other]) {
      await database.asRuntime(tenant, async (client) => {
        await client.query(`INSERT INTO "user" (id, email, updated_at) VALUES ($1, $2, now())`, [
          tenant.userId,
          `${tenant.userId}@example.test`,
        ]);
        await client.query(
          `INSERT INTO membership (workspace_id, user_id, role) VALUES ($1, $2, 'OWNER')`,
          [tenant.workspaceId, tenant.userId],
        );
      });
    }

    // Even in a request that already has a workspace.
    const seen = await requestContext.run(
      { requestId: uuidv7(), userId: mine.userId, tenant: other },
      () =>
        unitOfWork.readAsUser(async () => ({
          session: await sessionOf(transaction.client),
          memberships: await transaction.client.membership.findMany(),
          workspaces: await transaction.client.workspace.findMany(),
        })),
    );

    expect(seen.session).toMatchObject({ workspace_id: null, user_id: mine.userId });
    expect(seen.memberships).toMatchObject([{ workspaceId: mine.workspaceId }]);
    expect(seen.workspaces).toEqual([]);
  });

  it('refuses every write when it acts for the user alone', async () => {
    const { userId } = await createWorkspace();

    const error: unknown = await requestContext
      .run({ requestId: uuidv7(), userId }, () =>
        unitOfWork.readAsUser(() => transaction.client.$executeRaw`DELETE FROM session`),
      )
      .catch((reason: unknown) => reason);

    expect(sqlStateOf(error)).toBe('25006');
  });

  it('answers that the database is unavailable during an outage, then recovers', async () => {
    const tenant = await createWorkspace();
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const work = vi.fn(() => Promise.resolve());

    await database.interrupt();
    try {
      await expect(inRequest(tenant, () => unitOfWork.run(work))).rejects.toThrow(
        DatabaseUnavailableError,
      );
    } finally {
      await database.restore();
    }

    expect(work).not.toHaveBeenCalled();
    await expect(inRequest(tenant, () => unitOfWork.run(work))).resolves.toBeUndefined();
  });

  it('answers that the database is unavailable when every connection stays busy', async () => {
    const tenant = await createWorkspace();
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    let started!: () => void;
    const busy = new Promise<void>((resolve) => (started = resolve));

    // Holds the only connection longer than a unit of work waits for one (2 s).
    const holder = inRequest(tenant, () =>
      unitOfWork.run(async () => {
        started();
        await transaction.client.$queryRaw`SELECT 1 AS done FROM pg_sleep(2.5)`;
      }),
    );
    await busy;
    const waiting = inRequest(tenant, () => unitOfWork.run(() => Promise.resolve()));

    await expect(waiting).rejects.toThrow(DatabaseUnavailableError);
    await holder;
    expect(warn).toHaveBeenCalledExactlyOnceWith(
      expect.stringMatching(/^No transaction could be opened: /),
    );
  });
});
