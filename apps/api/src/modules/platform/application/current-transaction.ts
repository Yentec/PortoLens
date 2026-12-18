import type { Prisma } from '../../../generated/prisma/client.js';

/** The Prisma client of the transaction, without `$transaction`, `$connect` and the like. */
export type TransactionClient = Prisma.TransactionClient;

/**
 * The transaction of the unit of work being run, for the repositories of every module (ADR 0021).
 * There is no other way to the database: PrismaService is not exported.
 *
 * It lives in `application` only because other modules may not import `platform/infrastructure`
 * (dependency-cruiser); use cases depend on their repositories, never on this class.
 * Never `import type` it: decorator metadata needs the runtime class.
 */
export abstract class CurrentTransaction {
  /**
   * @throws NoUnitOfWorkError outside of a unit of work: a query there would run without the
   * settings of Row-Level Security and seem to find nothing.
   */
  abstract get client(): TransactionClient;
}

/** A repository ran outside of a unit of work: a bug. */
export class NoUnitOfWorkError extends Error {
  override readonly name = 'NoUnitOfWorkError';

  constructor() {
    super('No unit of work is running here.');
  }
}
