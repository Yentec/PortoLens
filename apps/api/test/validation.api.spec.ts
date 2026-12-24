import { Logger } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { expectProblem } from './support/expect-problem.js';
import { RECEIVED_INPUTS } from './support/probe.module.js';
import { startTestApp } from './support/test-app.js';

const ITEM_ID = '0193c4f2-7a1e-7c3d-9f00-2b8e5a6d4c10';
const VALID_BODY = { label: 'Groceries', lines: [{ amount: '-12.50' }] };

describe('request validation (ADR 0022)', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    app = await startTestApp();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    RECEIVED_INPUTS.length = 0;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  /** The validation probe: path `itemId` (UUID), query `limit` (1 to 100), body as VALID_BODY. */
  const validate = (body: object = VALID_BODY, query = 'limit=10', itemId = ITEM_ID) =>
    request(app.getHttpServer()).post(`/api/probe/validation/${itemId}?${query}`).send(body);

  it('hands the controller its inputs once parsed: path, query and body, converted', async () => {
    const response = await validate();

    expect(response.status).toBe(201);
    // The query arrives as text: its schema turns `limit` into a number.
    expect(response.body).toEqual({
      params: { itemId: ITEM_ID },
      query: { limit: 10 },
      body: VALID_BODY,
    });
    expect(RECEIVED_INPUTS).toHaveLength(1);
  });

  it('answers 400 VALIDATION_FAILED with where and what, and the controller never runs', async () => {
    const response = await validate({ label: 'x'.repeat(21), lines: [{ amount: '12,50' }] });

    expectProblem(response, 400, 'VALIDATION_FAILED');
    expect(response.body).toMatchObject({
      params: {},
      errors: [
        { path: ['label'], code: 'too_big' },
        { path: ['lines', 0, 'amount'], code: 'invalid_format' },
      ],
    });
    expect(RECEIVED_INPUTS).toEqual([]);
  });

  it('never sends back a message of Zod nor a value received', async () => {
    const response = await validate({
      label: 'SENTINEL'.repeat(3),
      lines: [{ amount: 'SENTINEL' }],
    });

    expectProblem(response, 400, 'VALIDATION_FAILED');
    expect(response.text).not.toContain('SENTINEL');
    expect(response.text).not.toMatch(/expected|Invalid|Too big|pattern/);
  });

  it('refuses unknown properties, nested ones included, each at its own path', async () => {
    const response = await validate({
      ...VALID_BODY,
      lines: [{ amount: '1', note: 'x' }],
      categoryId: ITEM_ID,
    });

    expectProblem(response, 400, 'VALIDATION_FAILED');
    expect(response.body).toMatchObject({
      errors: [
        { path: ['lines', 0, 'note'], code: 'unrecognized_keys' },
        { path: ['categoryId'], code: 'unrecognized_keys' },
      ],
    });
    expect(RECEIVED_INPUTS).toEqual([]);
  });

  it.each([
    [
      'a missing body',
      () => request(app.getHttpServer()).post(`/api/probe/validation/${ITEM_ID}?limit=10`),
    ],
    ['an array instead of an object', () => validate([VALID_BODY])],
  ])('reports %s at the root of the body', async (_label, send) => {
    const response = await send();

    expectProblem(response, 400, 'VALIDATION_FAILED');
    expect(response.body).toMatchObject({ errors: [{ path: [], code: 'invalid_type' }] });
  });

  it.each([
    ['a value out of range', 'limit=1000', { path: ['limit'], code: 'too_big' }],
    ['a missing value', '', { path: ['limit'], code: 'invalid_type' }],
    [
      'a repeated value, which Express turns into an array',
      'limit=1&limit=2',
      {
        path: ['limit'],
        code: 'invalid_type',
      },
    ],
    ['an unknown parameter', 'limit=10&debug=1', { path: ['debug'], code: 'unrecognized_keys' }],
  ])('validates the query: %s', async (_label, query, error) => {
    const response = await validate(VALID_BODY, query);

    expectProblem(response, 400, 'VALIDATION_FAILED');
    expect(response.body).toMatchObject({ errors: [error] });
    expect(RECEIVED_INPUTS).toEqual([]);
  });

  it.each([
    ['a malformed identifier', 'not-a-uuid'],
    ['a UUID without hyphens, which PostgreSQL would accept', '0193c4f27a1e7c3d9f002b8e5a6d4c10'],
  ])(
    'answers a path parameter that fails its schema like an unknown resource: %s (ADR 0028)',
    async (_label, itemId) => {
      const logError = vi.spyOn(Logger.prototype, 'error');

      const response = await validate(VALID_BODY, 'limit=10', itemId);

      expectProblem(response, 404, 'NOT_FOUND');
      // Nothing tells it apart from an unknown route: no list of errors.
      expect(response.body).not.toHaveProperty('errors');
      expect(RECEIVED_INPUTS).toEqual([]);
      expect(logError).not.toHaveBeenCalled();
    },
  );

  describe('text that PostgreSQL cannot store (ADR 0028)', () => {
    it.each([
      ['a NUL character', 'Groc\u0000eries'],
      ['a lone surrogate', 'Groc\uD800eries'],
    ])('refuses %s in a body value that its schema accepts', async (_label, label) => {
      const response = await validate({ ...VALID_BODY, label });

      expectProblem(response, 400, 'VALIDATION_FAILED');
      expect(response.body).toMatchObject({
        errors: [{ path: ['label'], code: 'invalid_format' }],
      });
      expect(RECEIVED_INPUTS).toEqual([]);
    });

    it('refuses a key of a loose object, which its schema lets through', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/probe/body')
        .send({ ['note\u0000']: 1 });

      expectProblem(response, 400, 'VALIDATION_FAILED');
      expect(response.body).toMatchObject({
        errors: [{ path: ['note\u0000'], code: 'invalid_key' }],
      });
    });

    it('refuses a NUL character in a query value, decoded from %00', async () => {
      const response = await validate(VALID_BODY, 'limit=10&search=a%00b');

      expectProblem(response, 400, 'VALIDATION_FAILED');
      expect(response.body).toMatchObject({
        errors: [{ path: ['search'], code: 'invalid_format' }],
      });
      expect(RECEIVED_INPUTS).toEqual([]);
    });

    it('refuses a NUL character in a query name', async () => {
      const response = await validate(VALID_BODY, 'limit=10&a%00=1');

      expectProblem(response, 400, 'VALIDATION_FAILED');
      expect(response.body).toMatchObject({
        errors: [
          { path: ['a\u0000'], code: 'invalid_key' },
          { path: ['a\u0000'], code: 'unrecognized_keys' },
        ],
      });
    });

    it('answers a NUL character in a path parameter like an unknown resource', async () => {
      // The schema of this route accepts any text: only the NUL character makes it fail.
      const response = await request(app.getHttpServer()).get('/api/probe/items/a%00b');

      expectProblem(response, 404, 'NOT_FOUND');
    });

    // About 98 kB, under the 100 kB limit: deeper than a recursive walk could go.
    const DEPTH = 49_000;
    const deepBody = (leaf: string) =>
      request(app.getHttpServer())
        .post('/api/probe/body')
        .set('Content-Type', 'application/json')
        .send(`{"a":${'['.repeat(DEPTH)}"${leaf}"${']'.repeat(DEPTH)}}`);

    it('reads a body nested deeper than the call stack allows, without failing', async () => {
      const response = await deepBody('x');

      expect(response.status).toBe(201);
    });

    it('finds unsafe text at the bottom of a deeply nested body', async () => {
      const response = await deepBody('\\u0000');

      expectProblem(response, 400, 'VALIDATION_FAILED');
      const [error] = (response.body as { errors: { path: unknown[]; code: string }[] }).errors;
      expect(error?.code).toBe('invalid_format');
      expect(error?.path).toHaveLength(DEPTH + 1);
    });
  });

  it.each([
    [
      'a body',
      () => request(app.getHttpServer()).post('/api/probe/unvalidated/body').send({ a: 1 }),
    ],
    ['a query', () => request(app.getHttpServer()).get('/api/probe/unvalidated/query?a=1')],
    ['a path parameter', () => request(app.getHttpServer()).get('/api/probe/unvalidated/param/1')],
  ])('treats %s read without a Zod DTO as a bug, whatever the request', async (_label, send) => {
    const logError = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);

    const response = await send();

    expectProblem(response, 500, 'INTERNAL_ERROR');
    expect(logError).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining('UnvalidatedInputError'),
      expect.any(String),
    );
    expect(RECEIVED_INPUTS).toEqual([]);
  });
});
