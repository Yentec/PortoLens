/**
 * Creates the shadow database of `prisma migrate dev`, owned by app_migrator (`npm run db:shadow`).
 *
 * Local and CI only: production applies migrations with `prisma migrate deploy`, which needs no
 * shadow database. Run it after `npm run db:roles`. Safe to run any number of times: it creates
 * the database when it is missing and gives it back to app_migrator when its owner changed.
 */
import pg from 'pg';
import { MIGRATOR_ROLE, readRoleCredentials } from './role-credentials.ts';
import { shadowDatabaseName } from './shadow-database.ts';

async function main(): Promise<void> {
  // Same checks as db:roles: DATABASE_MIGRATOR_URL connects as app_migrator to the database of
  // DATABASE_ADMIN_URL, so prisma.config.ts derives the same shadow name from it.
  const credentials = readRoleCredentials(process.env);
  const shadow = shadowDatabaseName(new URL(credentials.adminUrl));

  const client = new pg.Client({ connectionString: credentials.adminUrl });
  await client.connect();
  try {
    const role = await client.query('SELECT 1 FROM pg_roles WHERE rolname = $1', [MIGRATOR_ROLE]);
    if (role.rowCount === 0) {
      throw new Error(`Role ${MIGRATOR_ROLE} does not exist: run npm run db:roles first.`);
    }

    const existing = await client.query<{ owner: string }>(
      'SELECT pg_get_userbyid(datdba) AS owner FROM pg_database WHERE datname = $1',
      [shadow],
    );
    // CREATE DATABASE takes no bound parameters and cannot run in a transaction or a DO block.
    const database = client.escapeIdentifier(shadow);
    const owner = client.escapeIdentifier(MIGRATOR_ROLE);
    const current = existing.rows[0];
    if (current === undefined) {
      await client.query(`CREATE DATABASE ${database} OWNER ${owner}`);
      process.stdout.write(`Shadow database ${shadow} created, owned by ${MIGRATOR_ROLE}.\n`);
    } else if (current.owner !== MIGRATOR_ROLE) {
      await client.query(`ALTER DATABASE ${database} OWNER TO ${owner}`);
      process.stdout.write(`Shadow database ${shadow} given back to ${MIGRATOR_ROLE}.\n`);
    } else {
      process.stdout.write(`Shadow database ${shadow} is up to date.\n`);
    }
  } finally {
    await client.end();
  }
}

try {
  await main();
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`db:shadow failed: ${message}\n`);
  process.exitCode = 1;
}
