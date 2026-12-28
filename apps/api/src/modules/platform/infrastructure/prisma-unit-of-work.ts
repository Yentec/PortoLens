import { AsyncLocalStorage } from 'node:async_hooks';

import { Injectable, Logger } from '@nestjs/common';

import { Prisma } from '../../../generated/prisma/client.js';
import {
  type CurrentTransaction,
  NoUnitOfWorkError,
  type TransactionClient,
} from '../application/current-transaction.js';
import { DatabaseUnavailableError } from '../application/database-unavailable.error.js';
import { describeError, sqlStateOf } from '../application/describe-error.js';
import { RequestContext, type Tenant } from '../application/request-context.js';
import {
  NestedUnitOfWorkError,
  TransactionAbortedError,
  type UnitOfWork,
  type UnitOfWorkOptions,
} from '../application/unit-of-work.js';
import { PrismaService } from './prisma.service.js';

/** Wait for a connection: as long as the pool itself waits (`PrismaService`). */
const MAX_WAIT_MS = 2_000;

/** The whole unit of work, from BEGIN to COMMIT. Prisma rolls back past it (P2028). */
const TIMEOUT_MS = 5_000;

/** What `app_workspace_id()` reads as NULL: no row belongs to it. */
const NO_WORKSPACE = '';

/** SQLSTATE of a statement sent after another one failed in the same transaction. */
const IN_FAILED_TRANSACTION = '25P02';

/**
 * Interactive Prisma transactions that set the tenant of the request for Row-Level Security
 * (ADR 0009, ADR 0021). Provided as both `UnitOfWork` and `CurrentTransaction`.
 */
@Injectable()
export class PrismaUnitOfWork implements UnitOfWork, CurrentTransaction {
  private readonly logger = new Logger('UnitOfWork');

  private readonly transactions = new AsyncLocalStorage<TransactionClient>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly requestContext: RequestContext,
  ) {}

  get client(): TransactionClient {
    const client = this.transactions.getStore();
    if (client === undefined) {
      throw new NoUnitOfWorkError();
    }
    return client;
  }

  async run<T>(work: () => Promise<T>, options: UnitOfWorkOptions = {}): Promise<T> {
    return this.inTransaction(this.requestContext.tenant, options, work);
  }

  async readAsUser<T>(work: () => Promise<T>): Promise<T> {
    const { userId } = this.requestContext;
    return this.inTransaction({ workspaceId: NO_WORKSPACE, userId }, { readOnly: true }, work);
  }

  private async inTransaction<T>(
    { workspaceId, userId }: Tenant,
    options: UnitOfWorkOptions,
    work: () => Promise<T>,
  ): Promise<T> {
    if (this.transactions.getStore() !== undefined) {
      throw new NestedUnitOfWorkError();
    }

    // Prisma calls the callback once it holds a connection and BEGIN succeeded.
    let opened = false;
    try {
      return await this.prisma.client.$transaction(
        async (client) => {
          opened = true;
          if (options.readOnly === true) {
            await client.$executeRaw`SET TRANSACTION READ ONLY`;
          }
          // Transaction-local (`true`): COMMIT and ROLLBACK reset both before the connection
          // returns to the pool.
          await client.$executeRaw`
            SELECT set_config('app.workspace_id', ${workspaceId}, true),
                   set_config('app.user_id', ${userId}, true)`;
          const result = await this.transactions.run(client, work);
          await ensureNotAborted(client);
          return result;
        },
        {
          // The default of PostgreSQL, stated so that a server setting cannot change it. Rules
          // across aggregates take row locks instead (ADR 0011).
          isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
          maxWait: MAX_WAIT_MS,
          timeout: TIMEOUT_MS,
        },
      );
    } catch (error) {
      if (opened) {
        throw error;
      }
      // Nothing ran: the request is valid and may be sent again (503).
      this.logger.warn(`No transaction could be opened: ${describeError(error).summary}`);
      throw new DatabaseUnavailableError();
    }
  }
}

/**
 * PostgreSQL rejects any statement after a failed one, until the end of the transaction. One more
 * statement therefore tells whether `work` caught the error of a failed statement.
 */
async function ensureNotAborted(client: TransactionClient): Promise<void> {
  try {
    await client.$executeRaw`SELECT 1`;
  } catch (error) {
    if (sqlStateOf(error) === IN_FAILED_TRANSACTION) {
      throw new TransactionAbortedError();
    }
    throw error;
  }
}
