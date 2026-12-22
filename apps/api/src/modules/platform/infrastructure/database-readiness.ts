import { Injectable, Logger } from '@nestjs/common';

import { DatabaseUnavailableError } from '../application/database-unavailable.error.js';
import { describeError } from '../application/describe-error.js';
import { PrismaService } from './prisma.service.js';

/** Longer than the connection timeout of the pool, whose error is more precise. */
const READINESS_TIMEOUT_MS = 3_000;

/**
 * Tells whether the database answers. The endpoint is public and not rate limited, so calling it
 * repeatedly must stay harmless:
 * - a query still waiting for its answer is reused, so at most one connection of the pool is used;
 * - simultaneous calls share one check, so an outage logs one line per check, not one per call.
 */
@Injectable()
export class DatabaseReadiness {
  private readonly logger = new Logger(DatabaseReadiness.name);

  private currentCheck: Promise<void> | undefined;
  private currentQuery: Promise<void> | undefined;

  constructor(private readonly prisma: PrismaService) {}

  /** @throws DatabaseUnavailableError when the database does not answer in time. */
  async check(): Promise<void> {
    this.currentCheck ??= this.runCheck().finally(() => {
      this.currentCheck = undefined;
    });
    await this.currentCheck;
  }

  private async runCheck(): Promise<void> {
    this.currentQuery ??= this.query().finally(() => {
      this.currentQuery = undefined;
    });
    try {
      await withTimeout(this.currentQuery, READINESS_TIMEOUT_MS);
    } catch (error) {
      this.logger.warn(`The database is not ready: ${describeError(error).summary}`);
      throw new DatabaseUnavailableError();
    }
  }

  private async query(): Promise<void> {
    await this.prisma.client.$queryRaw`SELECT 1`;
  }
}

class ReadinessTimeoutError extends Error {}

/** Stops waiting after `delay`. The promise itself goes on: nothing can cancel a query. */
async function withTimeout(promise: Promise<void>, delay: number): Promise<void> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new ReadinessTimeoutError());
    }, delay);
  });
  try {
    await Promise.race([promise, timeout]);
  } finally {
    clearTimeout(timer);
  }
}
