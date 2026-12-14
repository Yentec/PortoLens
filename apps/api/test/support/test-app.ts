import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';

import { AppModule } from '../../src/app.module.js';
import { APP_OPTIONS, configureApp } from '../../src/app.setup.js';
import type { AppConfig } from '../../src/config/app-config.js';
import { ProbeModule } from './probe.module.js';
import { testConfig } from './test-config.js';

/**
 * The API as main.ts builds it, plus the probe routes (`/api/probe/…`).
 * By default its database is unreachable (see `testConfig`).
 * The caller closes it (`afterAll`).
 */
export async function startTestApp(
  config: AppConfig = testConfig(),
): Promise<NestExpressApplication> {
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule.register(config), ProbeModule],
  }).compile();
  const app = configureApp(moduleRef.createNestApplication<NestExpressApplication>(APP_OPTIONS));
  await app.init();
  return app;
}
