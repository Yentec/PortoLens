import type { Server } from 'node:http';

import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { healthResponseSchema } from '@portolens/contracts';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { testConfig } from './support/test-config.js';

describe('GET /api/health', () => {
  let app: INestApplication<Server>;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule.register(testConfig())],
    }).compile();
    app = configureApp(moduleRef.createNestApplication<INestApplication<Server>>());
    await app.init();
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

  it('answers 404 outside the known routes', async () => {
    const response = await request(app.getHttpServer()).get('/api/unknown');

    expect(response.status).toBe(404);
  });
});
