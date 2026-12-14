import { describe, expect, it } from 'vitest';

import { healthResponseSchema, readinessResponseSchema } from './health.js';

describe('healthResponseSchema', () => {
  it('accepts the response of a live API', () => {
    expect(healthResponseSchema.parse({ status: 'ok' })).toEqual({ status: 'ok' });
  });

  it.each([
    ['another status', { status: 'degraded' }],
    ['a missing status', {}],
    ['a status of the wrong type', { status: true }],
    ['null', null],
    ['an HTML error page read as text', '<html>502 Bad Gateway</html>'],
  ])('rejects %s', (_label, body) => {
    expect(healthResponseSchema.safeParse(body).success).toBe(false);
  });

  it('drops unknown properties, so the API can add one without breaking older clients', () => {
    expect(healthResponseSchema.parse({ status: 'ok', uptime: 42 })).toEqual({ status: 'ok' });
  });
});

describe('readinessResponseSchema', () => {
  it('accepts the response of a ready API', () => {
    expect(readinessResponseSchema.parse({ status: 'ready' })).toEqual({ status: 'ready' });
  });

  it('rejects the liveness response: being alive is not being ready', () => {
    expect(readinessResponseSchema.safeParse({ status: 'ok' }).success).toBe(false);
  });
});
