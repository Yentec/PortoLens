/**
 * Names the shadow database of `prisma migrate dev` (`npm run db:shadow`).
 *
 * `migrate dev` replays the migrations in a scratch "shadow" database to compute the next one.
 * app_migrator has no CREATEDB (ADR 0009), so Prisma cannot create it: the administrator creates
 * `<database>_shadow`, owned by app_migrator, and prisma.config.ts derives the same name from
 * DATABASE_MIGRATOR_URL. Prisma wipes the shadow database on every run: deriving its name with a
 * suffix means it can never be the main database.
 */

export const SHADOW_SUFFIX = '_shadow';

/** PostgreSQL silently truncates longer identifiers (NAMEDATALEN - 1). */
const MAX_IDENTIFIER_BYTES = 63;

export class ShadowDatabaseError extends Error {
  override readonly name = 'ShadowDatabaseError';
}

/** The shadow database name for the database a connection URL targets. */
export function shadowDatabaseName(databaseUrl: URL): string {
  const database = decodeDatabaseName(databaseUrl.pathname);
  if (database === '' || database.includes('/')) {
    throw new ShadowDatabaseError('DATABASE_ADMIN_URL must name a database (e.g. /portolens).');
  }
  const shadow = `${database}${SHADOW_SUFFIX}`;
  if (Buffer.byteLength(shadow, 'utf8') > MAX_IDENTIFIER_BYTES) {
    throw new ShadowDatabaseError(
      `The shadow database name "${shadow}" is longer than ${MAX_IDENTIFIER_BYTES} bytes: ` +
        'PostgreSQL would truncate it. Use a shorter database name.',
    );
  }
  return shadow;
}

function decodeDatabaseName(pathname: string): string {
  try {
    return decodeURIComponent(pathname.slice(1));
  } catch {
    throw new ShadowDatabaseError('DATABASE_ADMIN_URL contains an invalid percent-encoding.');
  }
}
