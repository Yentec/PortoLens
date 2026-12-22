import { Injectable, Logger, type OnApplicationShutdown } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';

import { AppConfig } from '../../../config/app-config.js';
import { PrismaClient } from '../../../generated/prisma/client.js';
import { describeError } from '../application/describe-error.js';
import { RequestContext } from '../application/request-context.js';

/** Wait for a free or new connection. node-postgres waits forever by default. */
const CONNECTION_TIMEOUT_MS = 2_000;

/**
 * Wait for the answer to a query, also unlimited by default. It frees the connection when the
 * network is cut without a notice, so it is much longer than any expected query.
 */
const QUERY_TIMEOUT_MS = 10_000;

/**
 * Owns the Prisma client and its connection pool, as the runtime role (ADR 0009).
 *
 * Internal to the platform module, which does not export it: outside a unit of work no workspace
 * is set, so Row-Level Security hides every row and a query seems to find nothing.
 *
 * The client connects on its first query, so the API starts without a database, and reconnects by
 * itself after an outage; `GET /api/health/ready` tells whether the database answers.
 */
@Injectable()
export class PrismaService implements OnApplicationShutdown {
  readonly client: PrismaClient;

  private readonly logger = new Logger(PrismaService.name);

  constructor(config: AppConfig, requestContext: RequestContext) {
    const adapter = new PrismaPg(
      {
        connectionString: config.database.url,
        max: config.database.poolSize,
        connectionTimeoutMillis: CONNECTION_TIMEOUT_MS,
        query_timeout: QUERY_TIMEOUT_MS,
      },
      {
        // An idle connection was closed, e.g. by a database restart. The pool replaces it.
        // Out of the request that happened to open that connection, long before.
        onPoolError: (error) => {
          requestContext.outside(() => {
            this.logger.warn(`Idle database connection lost: ${describeError(error).summary}`);
          });
        },
      },
    );
    // No query logs: they would hold amounts and labels (ADR 0013).
    this.client = new PrismaClient({ adapter, log: [] });
  }

  /**
   * NestJS calls this hook once the HTTP server is closed, so the last requests still have their
   * database. In `onModuleDestroy`, which runs before, a late query would silently reconnect.
   */
  async onApplicationShutdown(): Promise<void> {
    await this.client.$disconnect();
  }
}
