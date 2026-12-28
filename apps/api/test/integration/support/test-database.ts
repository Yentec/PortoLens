/**
 * One real database per test file, cloned from the migrated template (ADR 0015).
 *
 * Tests COMMIT for real: deferred constraint triggers never run on ROLLBACK. Data therefore stays
 * until the end of the file: tests of the same file use their own workspaces.
 */
import { randomBytes } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, inject } from 'vitest';
import { derivedDatabaseName } from '../../../scripts/shadow-database.js';
import { databaseUrl, TEST_SUFFIX } from './settings.js';

/** What a request sets before its queries (ADR 0009). Nothing is set for a missing value. */
export interface RequestContext {
  readonly workspaceId?: string;
  readonly userId?: string;
}

type Work<T> = (client: pg.PoolClient) => Promise<T>;

export interface TestDatabase {
  /** Connection URL of app_runtime, to start the API on this database (`startTestApp`). */
  readonly runtimeUrl: string;
  /** Runs the tested SQL in a committed transaction, as the application does (app_runtime). */
  asRuntime<T>(context: RequestContext, work: Work<T>): Promise<T>;
  /**
   * Prepares test data in a committed transaction, as the table owner (app_migrator). Row-Level
   * Security is forced, so it needs a context too.
   */
  asOwner<T>(context: RequestContext, work: Work<T>): Promise<T>;
  /** Simulates an outage: closes every connection and refuses new ones until `restore()`. */
  interrupt(): Promise<void>;
  restore(): Promise<void>;
}

/** Call it once, at the top level of a test file. */
export function useTestDatabase(): TestDatabase {
  const settings = inject('testDatabases');
  const name = derivedDatabaseName(
    new URL(settings.adminUrl),
    `${TEST_SUFFIX}${randomBytes(4).toString('hex')}`,
  );
  // Pools connect on first use, once beforeAll has created the database.
  const owner = new pg.Pool({ connectionString: databaseUrl(settings.ownerUrl, name), max: 5 });
  const runtimeUrl = databaseUrl(settings.runtimeUrl, name);
  const runtime = new pg.Pool({ connectionString: runtimeUrl, max: 5 });
  for (const pool of [owner, runtime]) {
    // interrupt() closes idle connections: without a listener, that would end the process.
    pool.on('error', () => undefined);
  }

  beforeAll(async () => {
    await runAsAdmin(settings.adminUrl, (admin) =>
      admin.query(
        `CREATE DATABASE ${admin.escapeIdentifier(name)}
           TEMPLATE ${admin.escapeIdentifier(settings.template)}`,
      ),
    );
  });

  // The database stays until global-setup.ts drops them all, once every test is done. DROP DATABASE
  // makes PostgreSQL write everything to disk: on a busy disk, the whole server stops answering for
  // seconds, and the tests of the other files fail on connections that take more than 2 s.
  afterAll(async () => {
    await Promise.all([owner.end(), runtime.end()]);
  });

  return {
    runtimeUrl,
    asRuntime: (context, work) => inTransaction(runtime, context, work),
    asOwner: (context, work) => inTransaction(owner, context, work),
    interrupt: () =>
      runAsAdmin(settings.adminUrl, async (admin) => {
        await admin.query(
          `ALTER DATABASE ${admin.escapeIdentifier(name)} WITH ALLOW_CONNECTIONS false`,
        );
        await admin.query(
          'SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1',
          [name],
        );
      }),
    restore: () =>
      runAsAdmin(settings.adminUrl, (admin) =>
        admin.query(`ALTER DATABASE ${admin.escapeIdentifier(name)} WITH ALLOW_CONNECTIONS true`),
      ),
  };
}

async function runAsAdmin(
  adminUrl: string,
  work: (admin: pg.Client) => Promise<unknown>,
): Promise<void> {
  const admin = new pg.Client({ connectionString: adminUrl });
  await admin.connect();
  try {
    await work(admin);
  } finally {
    await admin.end();
  }
}

async function inTransaction<T>(pool: pg.Pool, context: RequestContext, work: Work<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await setContext(client, 'app.workspace_id', context.workspaceId);
    await setContext(client, 'app.user_id', context.userId);
    const result = await work(client);
    // After a failed statement, PostgreSQL answers ROLLBACK to COMMIT, without an error.
    const { command } = await client.query('COMMIT');
    if (command !== 'COMMIT') {
      throw new Error('Nothing was committed: the test swallowed an SQL error in its transaction.');
    }
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function setContext(
  client: pg.PoolClient,
  setting: 'app.workspace_id' | 'app.user_id',
  value: string | undefined,
): Promise<void> {
  if (value !== undefined) {
    await client.query('SELECT set_config($1, $2, true)', [setting, value]);
  }
}
