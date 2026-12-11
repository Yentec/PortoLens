/**
 * Creates or updates the PostgreSQL roles of the application (`npm run db:roles`).
 *
 * Runs with Node.js type stripping, without a build. The SQL lives in prisma/roles.sql; this
 * program only checks the connection URLs and passes the role passwords as bound parameters.
 * Safe to run any number of times (ADR 0010: roles are created by infrastructure, not migrations).
 */
import pg from 'pg';
import { applyRoles } from './apply-roles.ts';
import { readRoleCredentials } from './role-credentials.ts';

async function main(): Promise<void> {
  const credentials = readRoleCredentials(process.env);

  const client = new pg.Client({ connectionString: credentials.adminUrl });
  await client.connect();
  try {
    await applyRoles(client, credentials);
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
