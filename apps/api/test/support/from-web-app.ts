import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';

import { AppConfig } from '../../src/config/app-config.js';

/**
 * Requests as the web application sends them, with its `Origin`: the API refuses any other write
 * (ADR 0034). Call it for each request: it would otherwise send back the cookies it receives.
 */
export function fromWebApp(app: NestExpressApplication) {
  return request.agent(app.getHttpServer()).set('Origin', app.get(AppConfig).appOrigin);
}
