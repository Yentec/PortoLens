import type { PrismaClient } from '../../../generated/prisma/client.js';

type AuthTables = Pick<PrismaClient, 'user' | 'session' | 'authAccount' | 'verification'>;

/** The authentication tables, alone or in one transaction. */
export interface AuthDatabaseClient extends AuthTables {
  $transaction<T>(work: (tables: AuthTables) => Promise<T>): Promise<T>;
}

/**
 * The authentication tables, for the `identity` module only (ADR 0032). They are used before the
 * user is known, so outside of any unit of work: they belong to no workspace and have no Row-Level
 * Security (ADR 0009, ADR 0030). Everything else goes through `CurrentTransaction` (ADR 0021).
 *
 * It lives in `application` only because other modules may not import `platform/infrastructure`.
 * Never `import type` it: decorator metadata needs the runtime class.
 */
export abstract class AuthDatabase {
  abstract readonly client: AuthDatabaseClient;

  /**
   * Whether `error`, or one of its causes, tells that the database cannot be reached or does not
   * answer. Better Auth queries it by itself: nothing else tells an outage from a bug.
   */
  abstract isOutage(error: unknown): boolean;
}
