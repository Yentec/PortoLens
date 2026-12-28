import { Injectable, Module } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { describe, expect, it } from 'vitest';

import { testConfig } from '../../../test/support/test-config.js';
import { ConfigModule } from '../../config/config.module.js';
import { AuditLog } from './application/audit-log.js';
import { Clock } from './application/clock.js';
import { CurrentTransaction } from './application/current-transaction.js';
import { IdGenerator } from './application/id-generator.js';
import { Mailer } from './application/mailer.js';
import { UnitOfWork } from './application/unit-of-work.js';
import { PrismaService } from './infrastructure/prisma.service.js';
import { PrismaAuditLog } from './infrastructure/prisma-audit-log.js';
import { PrismaUnitOfWork } from './infrastructure/prisma-unit-of-work.js';
import { SmtpMailer } from './infrastructure/smtp-mailer.js';
import { SystemClock } from './infrastructure/system-clock.js';
import { UuidV7IdGenerator } from './infrastructure/uuid-v7-id-generator.js';
import { PlatformModule } from './platform.module.js';

/** Stands for a use case of another module that depends on the ports only. */
@Injectable()
class CreatesEntities {
  constructor(
    readonly ids: IdGenerator,
    readonly clock: Clock,
    readonly audit: AuditLog,
    readonly mailer: Mailer,
  ) {}
}

/** Stands for a use case and for a repository of another module. */
@Injectable()
class UsesTheDatabase {
  constructor(
    readonly unitOfWork: UnitOfWork,
    readonly transaction: CurrentTransaction,
  ) {}
}

/** Stands for a repository that would skip the unit of work. */
@Injectable()
class QueriesDirectly {
  constructor(readonly prisma: PrismaService) {}
}

@Module({ imports: [PlatformModule], providers: [CreatesEntities, UsesTheDatabase] })
class ConsumerModule {}

describe('PlatformModule', () => {
  it('injects the UUIDv7 adapter wherever the IdGenerator port is required', async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [ConfigModule.register(testConfig()), ConsumerModule],
    }).compile();

    const consumer = moduleRef.get(CreatesEntities);

    expect(consumer.ids).toBeInstanceOf(UuidV7IdGenerator);
  });

  it('injects the audit log of the database wherever the AuditLog port is required', async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [ConfigModule.register(testConfig()), ConsumerModule],
    }).compile();

    expect(moduleRef.get(CreatesEntities).audit).toBeInstanceOf(PrismaAuditLog);
  });

  it('injects the clock of the machine wherever the Clock port is required', async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [ConfigModule.register(testConfig()), ConsumerModule],
    }).compile();

    const consumer = moduleRef.get(CreatesEntities);

    expect(consumer.clock).toBeInstanceOf(SystemClock);
  });

  it('injects the SMTP adapter wherever the Mailer port is required', async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [ConfigModule.register(testConfig()), ConsumerModule],
    }).compile();

    expect(moduleRef.get(CreatesEntities).mailer).toBeInstanceOf(SmtpMailer);
  });

  it('gives the unit of work and its transaction to other modules, as one object', async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [ConfigModule.register(testConfig()), ConsumerModule],
    }).compile();

    const consumer = moduleRef.get(UsesTheDatabase);

    expect(consumer.unitOfWork).toBeInstanceOf(PrismaUnitOfWork);
    expect(consumer.transaction).toBe(consumer.unitOfWork);
  });

  it('keeps PrismaService to itself: other modules go through the unit of work', async () => {
    const compilation = Test.createTestingModule({
      imports: [ConfigModule.register(testConfig()), PlatformModule],
      providers: [QueriesDirectly],
    }).compile();

    await expect(compilation).rejects.toThrow(/PrismaService/);
  });
});
