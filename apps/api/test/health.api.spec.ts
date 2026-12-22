import type { NestExpressApplication } from '@nestjs/platform-express';
import { healthResponseSchema } from '@portolens/contracts';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { startTestApp } from './support/test-app.js';

describe('GET /api/health', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    app = await startTestApp();
  });

  afterAll(async () => {
    await app.close();
  });

  it('answers 200 with an ok status', async () => {
    const response = await request(app.getHttpServer()).get('/api/health');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'ok' });
  });

  it('answers exactly the shared contract (ADR 0015)', async () => {
    const response = await request(app.getHttpServer()).get('/api/health');

    // strict(): the API must not even send fields that the contract does not declare.
    expect(healthResponseSchema.strict().safeParse(response.body).success).toBe(true);
  });
});
