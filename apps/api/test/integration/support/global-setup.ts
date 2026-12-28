/**
 * Creates the databases of the integration tests, once per run (ADR 0015): one per test file, cloned
 * from a template. The template is rebuilt each time with roles.sql and `prisma migrate deploy`, as
 * in production, so the tests always check the current migrations.
 *
 * Databases are created before the first test and dropped after the last one, never in between.
 * CREATE DATABASE writes to the disk while it holds a lock that every new connection needs
 * (RelationMappingLock), and DROP DATABASE forces a checkpoint. When the disk stalls, connections
 * to the whole server take seconds, and tests of the other files fail at random: the API waits 2 s.
 */
import { execFile } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv, promisify } from 'node:util';
import pg from 'pg';
import type { TestProject } from 'vitest/node';
import { applyRoles } from '../../../scripts/apply-roles.js';
import { readRoleCredentials, type RoleCredentials } from '../../../scripts/role-credentials.js';
import { derivedDatabaseName } from '../../../scripts/shadow-database.js';
import { databaseUrl, TEST_SUFFIX, type TestDatabaseSettings } from './settings.js';

const API_ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const ENV_FILE = fileURLToPath(new URL('../../../../../.env', import.meta.url));

export default async function setup(project: TestProject): Promise<() => Promise<void>> {
  const credentials = readRoleCredentials(readEnvironment());
  const adminUrl = new URL(credentials.adminUrl);
  const prefix = derivedDatabaseName(adminUrl, TEST_SUFFIX);
  const template = derivedDatabaseName(adminUrl, `${TEST_SUFFIX}template`);

  // Stays open during the whole run: it holds the lock.
  const admin = await connectAsAdmin(adminUrl);
  let databases: Record<string, string>;
  try {
    await lockTestDatabases(admin, prefix);
    await dropTestDatabases(admin, prefix); // left by an interrupted run
    await createTemplate(admin, template, credentials);
    const { testFiles } = await project.globTestFiles();
    databases = await cloneTemplate(admin, template, prefix, testFiles);
  } catch (error) {
    await admin.end();
    throw error;
  }

  project.provide('testDatabases', {
    adminUrl: credentials.adminUrl,
    ownerUrl: credentials.migratorUrl,
    runtimeUrl: credentials.runtimeUrl,
    databases,
  } satisfies TestDatabaseSettings);

  return async () => {
    try {
      await dropTestDatabases(admin, prefix);
    } finally {
      await admin.end();
    }
  };
}

/** The root .env, without changing process.env. Variables already set take precedence (CI). */
function readEnvironment(): NodeJS.Dict<string> {
  const file = existsSync(ENV_FILE) ? parseEnv(readFileSync(ENV_FILE, 'utf8')) : {};
  return { ...file, ...process.env };
}

async function connectAsAdmin(url: URL): Promise<pg.Client> {
  const client = new pg.Client({ connectionString: url.href });
  try {
    await client.connect();
  } catch (error) {
    if (error instanceof pg.DatabaseError) {
      throw error; // The server answered (wrong password, unknown database…).
    }
    throw new Error(
      `PostgreSQL is not reachable at ${url.host}: start it with "npm run db:up" ` +
        '(integration tests need a database).',
      { cause: error },
    );
  }
  return client;
}

/** Two runs at once would drop each other's databases. PostgreSQL frees the lock on disconnect. */
async function lockTestDatabases(admin: pg.Client, prefix: string): Promise<void> {
  const { rows } = await admin.query<{ locked: boolean }>(
    'SELECT pg_try_advisory_lock(hashtext($1)) AS locked',
    [prefix],
  );
  if (rows[0]?.locked !== true) {
    throw new Error('Another integration test run is in progress on this database: wait for it.');
  }
}

async function dropTestDatabases(admin: pg.Client, prefix: string): Promise<void> {
  // starts_with, not LIKE: "_" is a wildcard there.
  const { rows } = await admin.query<{ datname: string }>(
    'SELECT datname FROM pg_database WHERE starts_with(datname, $1)',
    [prefix],
  );
  for (const { datname } of rows) {
    await admin.query(`DROP DATABASE ${admin.escapeIdentifier(datname)} WITH (FORCE)`);
  }
}

async function createTemplate(
  admin: pg.Client,
  template: string,
  credentials: RoleCredentials,
): Promise<void> {
  const name = admin.escapeIdentifier(template);
  await admin.query(`CREATE DATABASE ${name}`);

  const client = new pg.Client({ connectionString: databaseUrl(credentials.adminUrl, template) });
  await client.connect();
  try {
    await applyRoles(client, credentials);
  } finally {
    await client.end();
  }

  await migrate(databaseUrl(credentials.migratorUrl, template));

  // PostgreSQL refuses to clone a database that has an open connection: forbid them.
  await admin.query(`ALTER DATABASE ${name} WITH ALLOW_CONNECTIONS false`);
}

/** One database per test file, even when the run is limited to some of them. */
async function cloneTemplate(
  admin: pg.Client,
  template: string,
  prefix: string,
  testFiles: readonly string[],
): Promise<Record<string, string>> {
  const databases: Record<string, string> = {};
  for (const [index, file] of testFiles.entries()) {
    const name = `${prefix}${index}`;
    await admin.query(
      `CREATE DATABASE ${admin.escapeIdentifier(name)}
         TEMPLATE ${admin.escapeIdentifier(template)}`,
    );
    databases[file] = name;
  }
  return databases;
}

async function migrate(migratorUrl: string): Promise<void> {
  // The CLI is run with Node.js directly: no shell, so the same call works on Windows and Linux.
  const prismaPackage = createRequire(import.meta.url).resolve('prisma/package.json');
  const cli = join(dirname(prismaPackage), 'build', 'index.js');
  try {
    await promisify(execFile)(process.execPath, [cli, 'migrate', 'deploy'], {
      cwd: API_ROOT,
      env: { ...process.env, DATABASE_MIGRATOR_URL: migratorUrl },
    });
  } catch (error) {
    const { stdout = '', stderr = '' } = error as { stdout?: string; stderr?: string };
    throw new Error(`prisma migrate deploy failed on the template:\n${stdout}${stderr}`, {
      cause: error,
    });
  }
}
