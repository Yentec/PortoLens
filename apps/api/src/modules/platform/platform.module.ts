import { Module } from '@nestjs/common';
import { ThrottlerModule } from '@nestjs/throttler';

import { AppConfig } from '../../config/app-config.js';
import { AuditLog } from './application/audit-log.js';
import { AuthDatabase } from './application/auth-database.js';
import { Clock } from './application/clock.js';
import { CurrentTransaction } from './application/current-transaction.js';
import { IdGenerator } from './application/id-generator.js';
import { Mailer } from './application/mailer.js';
import { RequestContext } from './application/request-context.js';
import { UnitOfWork } from './application/unit-of-work.js';
import { HealthController } from './http/health.controller.js';
import { RateLimitGuard } from './http/rate-limit.guard.js';
import { rateLimitOptions } from './http/rate-limit.js';
import { DatabaseReadiness } from './infrastructure/database-readiness.js';
import { IdempotencyStore } from './infrastructure/idempotency-store.js';
import { PrismaService } from './infrastructure/prisma.service.js';
import { PrismaAuditLog } from './infrastructure/prisma-audit-log.js';
import { PrismaAuthDatabase } from './infrastructure/prisma-auth-database.js';
import { PrismaUnitOfWork } from './infrastructure/prisma-unit-of-work.js';
import { SmtpMailer } from './infrastructure/smtp-mailer.js';
import { SystemClock } from './infrastructure/system-clock.js';
import { UuidV7IdGenerator } from './infrastructure/uuid-v7-id-generator.js';

/**
 * Cross-cutting building blocks (ADR 0011): database connection, unit of work, health probes,
 * request context, audit log, rate limit, emails, clock and identifier generation. Other modules import
 * PlatformModule to receive the exported ports. PrismaService is not exported on purpose: the
 * database is reached through the unit of work (ADR 0021), or through AuthDatabase for the
 * authentication tables (ADR 0032).
 */
@Module({
  imports: [ThrottlerModule.forRootAsync({ inject: [AppConfig], useFactory: rateLimitOptions })],
  controllers: [HealthController],
  providers: [
    PrismaService,
    DatabaseReadiness,
    IdempotencyStore,
    RequestContext,
    // Applied to every route by configureApp.
    RateLimitGuard,
    PrismaUnitOfWork,
    { provide: UnitOfWork, useExisting: PrismaUnitOfWork },
    { provide: CurrentTransaction, useExisting: PrismaUnitOfWork },
    { provide: AuditLog, useClass: PrismaAuditLog },
    { provide: AuthDatabase, useClass: PrismaAuthDatabase },
    { provide: Clock, useClass: SystemClock },
    { provide: IdGenerator, useClass: UuidV7IdGenerator },
    { provide: Mailer, useClass: SmtpMailer },
  ],
  exports: [
    AuditLog,
    AuthDatabase,
    Clock,
    CurrentTransaction,
    IdGenerator,
    Mailer,
    RequestContext,
    UnitOfWork,
  ],
})
export class PlatformModule {}
