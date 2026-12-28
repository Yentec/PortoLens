import { Logger, type LogLevel } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';

import { AppModule } from '../../src/app.module.js';
import { APP_OPTIONS, configureApp } from '../../src/app.setup.js';
import type { AppConfig } from '../../src/config/app-config.js';
import { Mailer } from '../../src/modules/platform/application/mailer.js';
import { ProbeModule } from './probe.module.js';
import { RecordingMailer } from './recording-mailer.js';
import { testConfig } from './test-config.js';

/**
 * Levels written by the API in tests: its own logger (RequestLogger) stays installed, but startup
 * and access lines would drown the test output. A test about them enables `log` itself.
 */
export const TEST_LOG_LEVELS: LogLevel[] = ['fatal', 'error', 'warn'];

/**
 * The API as main.ts builds it, plus the probe routes (`/api/probe/…`).
 * By default its database is unreachable (see `testConfig`). It sends no email: `app.get(Mailer)` is
 * a `RecordingMailer`.
 * The caller closes it (`afterAll`).
 */
export async function startTestApp(
  config: AppConfig = testConfig(),
): Promise<NestExpressApplication> {
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule.register(config), ProbeModule],
  })
    .overrideProvider(Mailer)
    .useClass(RecordingMailer)
    .compile();
  const app = configureApp(moduleRef.createNestApplication<NestExpressApplication>(APP_OPTIONS));
  Logger.overrideLogger(TEST_LOG_LEVELS);
  await app.init();
  return app;
}
