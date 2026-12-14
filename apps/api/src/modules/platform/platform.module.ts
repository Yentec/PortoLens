import { Module } from '@nestjs/common';

import { IdGenerator } from './application/id-generator.js';
import { HealthController } from './http/health.controller.js';
import { DatabaseReadiness } from './infrastructure/database-readiness.js';
import { PrismaService } from './infrastructure/prisma.service.js';
import { UuidV7IdGenerator } from './infrastructure/uuid-v7-id-generator.js';

/**
 * Cross-cutting building blocks (ADR 0011): database connection, health probes and identifier
 * generation. Other modules import PlatformModule to receive the exported ports.
 * PrismaService is not exported on purpose (see its comment).
 */
@Module({
  controllers: [HealthController],
  providers: [
    PrismaService,
    DatabaseReadiness,
    { provide: IdGenerator, useClass: UuidV7IdGenerator },
  ],
  exports: [IdGenerator],
})
export class PlatformModule {}
