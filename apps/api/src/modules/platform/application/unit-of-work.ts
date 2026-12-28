export interface UnitOfWorkOptions {
  /**
   * Refuses every write (SQLSTATE 25006). For reads, which need a unit of work as well: without
   * its settings, Row-Level Security hides every row.
   */
  readonly readOnly?: boolean;
}

/**
 * Runs work in one SQL transaction that acts for the tenant of the request (ADR 0009, ADR 0021).
 * Repositories reach that transaction through `CurrentTransaction`.
 *
 * `UnitOfWorkInterceptor` opens one around every request that has a tenant: use cases never call
 * `run`, except the creation of a workspace (ADR 0035).
 *
 * Commits when `work` resolves; rolls back and rethrows the very same error when it rejects.
 * An abstract class rather than an interface: it doubles as the NestJS injection token.
 * Never `import type` it: decorator metadata needs the runtime class.
 */
export abstract class UnitOfWork {
  /**
   * @throws NoTenantError when the request acts in no workspace.
   * @throws NestedUnitOfWorkError inside another unit of work.
   * @throws DatabaseUnavailableError when no transaction could be opened: nothing ran.
   * @throws TransactionAbortedError when `work` caught the error of a failed statement.
   */
  abstract run<T>(work: () => Promise<T>, options?: UnitOfWorkOptions): Promise<T>;

  /**
   * The same, read-only, for a request whose user acts in no workspace (ADR 0034): Row-Level Security
   * shows the memberships of the user, and nothing of any workspace. For the membership guard, and
   * the rare use cases without a workspace: `UnitOfWorkInterceptor` opens nothing for them.
   *
   * @throws NoUserError when the request has no signed-in user. The other errors are those of `run`.
   */
  abstract readAsUser<T>(work: () => Promise<T>): Promise<T>;
}

/**
 * A unit of work started inside another: a bug. Transactions stay explicit, one per request;
 * reusing the outer one would hide where a transaction begins and ends.
 */
export class NestedUnitOfWorkError extends Error {
  override readonly name = 'NestedUnitOfWorkError';

  constructor() {
    super('A unit of work cannot start inside another one.');
  }
}

/**
 * A statement failed and `work` caught its error, then returned normally: a bug. PostgreSQL would
 * answer ROLLBACK to the COMMIT, without any error, and the caller would believe its writes saved.
 */
export class TransactionAbortedError extends Error {
  override readonly name = 'TransactionAbortedError';

  constructor() {
    super('A statement failed in this unit of work: nothing was committed.');
  }
}
