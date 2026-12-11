/**
 * Applies prisma/roles.sql to the database a client is connected to.
 *
 * Shared by `npm run db:roles` and the integration tests, which therefore check the roles defined
 * in the repository. Safe to run any number of times.
 */
import { readFileSync } from 'node:fs';
import type { ClientBase } from 'pg';

const ROLES_SQL = new URL('../prisma/roles.sql', import.meta.url);

export interface RolePasswords {
  readonly migratorPassword: string;
  readonly runtimePassword: string;
}

/** The client must be connected as an administrator. */
export async function applyRoles(client: ClientBase, passwords: RolePasswords): Promise<void> {
  // Session settings read by roles.sql: the passwords travel as parameters, never as SQL text.
  await client.query(
    `SELECT set_config('portolens.migrator_password', $1, false),
            set_config('portolens.runtime_password', $2, false)`,
    [passwords.migratorPassword, passwords.runtimePassword],
  );
  // Several statements without parameters: one implicit transaction, all or nothing.
  await client.query(readFileSync(ROLES_SQL, 'utf8'));
}
