/**
 * Creates or updates the PostgreSQL roles of the application (`npm run db:roles`).
 *
 * Runs with Node.js type stripping, without a build. The SQL lives in prisma/roles.sql; this
 * program only checks the connection URLs and passes the role passwords as bound parameters.
 * Safe to run any number of times (ADR 0010: roles are created by infrastructure, not migrations).
 */
import { readFileSync } from 'node:fs';
import pg from 'pg';
import { readRoleCredentials } from './role-credentials.ts';

const ROLES_SQL = new URL('../prisma/roles.sql', import.meta.url);

async function main(): Promise<void> {
  const credentials = readRoleCredentials(process.env);
  const sql = readFileSync(ROLES_SQL, 'utf8');

  const client = new pg.Client({ connectionString: credentials.adminUrl });
  await client.connect();
  try {
    // Session settings read by roles.sql: the passwords travel as parameters, never as SQL text.
    await client.query(
      `SELECT set_config('portolens.migrator_password', $1, false),
              set_config('portolens.runtime_password', $2, false)`,
      [credentials.migratorPassword, credentials.runtimePassword],
    );
    // Several statements without parameters: one implicit transaction, all or nothing.
    await client.query(sql);
  } finally {
    await client.end();
  }

  process.stdout.write('Roles app_migrator, app_runtime and app_maintenance are up to date.\n');
}

try {
  await main();
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`db:roles failed: ${message}\n`);
  process.exitCode = 1;
}
