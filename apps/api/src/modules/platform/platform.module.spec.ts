import { Injectable, Module } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { describe, expect, it } from 'vitest';

import { testConfig } from '../../../test/support/test-config.js';
import { ConfigModule } from '../../config/config.module.js';
import { IdGenerator } from './application/id-generator.js';
import { PrismaService } from './infrastructure/prisma.service.js';
import { UuidV7IdGenerator } from './infrastructure/uuid-v7-id-generator.js';
import { PlatformModule } from './platform.module.js';

/** Stands for a use case of another module that depends on the port only. */
@Injectable()
class CreatesEntities {
  constructor(readonly ids: IdGenerator) {}
}

/** Stands for a repository that would skip the unit of work. */
@Injectable()
class QueriesDirectly {
  constructor(readonly prisma: PrismaService) {}
}

@Module({ imports: [PlatformModule], providers: [CreatesEntities] })
class ConsumerModule {}

describe('PlatformModule', () => {
  it('injects the UUIDv7 adapter wherever the IdGenerator port is required', async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [ConfigModule.register(testConfig()), ConsumerModule],
    }).compile();

    const consumer = moduleRef.get(CreatesEntities);

    expect(consumer.ids).toBeInstanceOf(UuidV7IdGenerator);
  });

  it('keeps PrismaService to itself: other modules go through the unit of work', async () => {
    const compilation = Test.createTestingModule({
      imports: [ConfigModule.register(testConfig()), PlatformModule],
      providers: [QueriesDirectly],
    }).compile();

    await expect(compilation).rejects.toThrow(/PrismaService/);
  });
});
