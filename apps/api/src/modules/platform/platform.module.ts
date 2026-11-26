import { Module } from '@nestjs/common';

import { IdGenerator } from './application/id-generator.js';
import { HealthController } from './http/health.controller.js';
import { UuidV7IdGenerator } from './infrastructure/uuid-v7-id-generator.js';

/**
 * Cross-cutting building blocks (ADR 0011): health endpoint and identifier generation.
 * Other modules import PlatformModule to receive the exported ports.
 */
@Module({
  controllers: [HealthController],
  providers: [{ provide: IdGenerator, useClass: UuidV7IdGenerator }],
  exports: [IdGenerator],
})
export class PlatformModule {}
