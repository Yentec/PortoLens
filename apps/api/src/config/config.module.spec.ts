import { Injectable, Module } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { describe, expect, it } from 'vitest';

import { AppConfig, loadConfig } from './app-config.js';
import { ConfigModule } from './config.module.js';

/** Stands for a provider of any module that needs a setting. */
@Injectable()
class ReadsSettings {
  constructor(readonly config: AppConfig) {}
}

/** Does not import ConfigModule: the configuration must reach it anyway (global module). */
@Module({ providers: [ReadsSettings] })
class ConsumerModule {}

describe('ConfigModule', () => {
  it('injects the registered configuration wherever AppConfig is required', async () => {
    const config = loadConfig({
      DATABASE_URL: 'postgresql://app_runtime@127.0.0.1:5432/portolens',
      SMTP_URL: 'smtp://localhost:1025',
      MAIL_FROM: 'no-reply@portolens.test',
      AUTH_SECRET: 'x'.repeat(32),
      APP_ORIGIN: 'http://localhost:5173',
    });

    const moduleRef = await Test.createTestingModule({
      imports: [ConfigModule.register(config), ConsumerModule],
    }).compile();

    expect(moduleRef.get(ReadsSettings).config).toBe(config);
  });
});
