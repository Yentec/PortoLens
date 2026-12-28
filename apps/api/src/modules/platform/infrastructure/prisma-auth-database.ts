import { Injectable } from '@nestjs/common';

import { AuthDatabase, type AuthDatabaseClient } from '../application/auth-database.js';
import { isDatabaseOutage } from './database-outage.js';
import { PrismaService } from './prisma.service.js';

/** The client and the pool of the API: only its type is narrowed to the authentication tables. */
@Injectable()
export class PrismaAuthDatabase extends AuthDatabase {
  readonly client: AuthDatabaseClient;

  constructor(prisma: PrismaService) {
    super();
    this.client = prisma.client;
  }

  isOutage(error: unknown): boolean {
    return isDatabaseOutage(error);
  }
}
