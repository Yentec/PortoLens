import { Injectable, Module } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { describe, expect, it } from 'vitest';

import { IdGenerator } from './application/id-generator.js';
import { UuidV7IdGenerator } from './infrastructure/uuid-v7-id-generator.js';
import { PlatformModule } from './platform.module.js';

/** Stands for a use case of another module that depends on the port only. */
@Injectable()
class CreatesEntities {
  constructor(readonly ids: IdGenerator) {}
}

@Module({ imports: [PlatformModule], providers: [CreatesEntities] })
class ConsumerModule {}

describe('PlatformModule', () => {
  it('injects the UUIDv7 adapter wherever the IdGenerator port is required', async () => {
    const moduleRef = await Test.createTestingModule({ imports: [ConsumerModule] }).compile();

    const consumer = moduleRef.get(CreatesEntities);

    expect(consumer.ids).toBeInstanceOf(UuidV7IdGenerator);
  });
});
