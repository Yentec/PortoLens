import { describe, expect, it } from 'vitest';

import { InvalidConfigError, loadConfig } from './app-config.js';

const DATABASE_URL = 'postgresql://app_runtime:runtime-password@127.0.0.1:5432/portolens';

/** The error that loadConfig throws for this environment. */
function configErrorFor(environment: Record<string, string | undefined>): InvalidConfigError {
  try {
    loadConfig(environment);
  } catch (error) {
    if (error instanceof InvalidConfigError) {
      return error;
    }
    throw error;
  }
  throw new Error('Expected loadConfig to reject this environment');
}

function invalidVariables(environment: Record<string, string | undefined>): string[] {
  return configErrorFor(environment).issues.map((issue) => issue.variable);
}

describe('loadConfig', () => {
  it('maps the environment to the typed configuration', () => {
    const config = loadConfig({
      PORT: '4000',
      DATABASE_URL,
      DATABASE_POOL_SIZE: '20',
      RATE_LIMIT_PER_MINUTE: '50',
    });

    expect(config).toEqual({
      port: 4000,
      database: { url: DATABASE_URL, poolSize: 20 },
      rateLimit: { requestsPerMinute: 50 },
    });
  });

  it('listens on port 3000 when PORT is absent', () => {
    expect(loadConfig({ DATABASE_URL }).port).toBe(3000);
  });

  it('opens at most 10 connections when DATABASE_POOL_SIZE is absent', () => {
    expect(loadConfig({ DATABASE_URL }).database.poolSize).toBe(10);
  });

  it.each(['', '0', '101', '-1', '5.5', 'ten'])(
    'rejects DATABASE_POOL_SIZE=%j (1 to 100)',
    (value) => {
      expect(invalidVariables({ DATABASE_POOL_SIZE: value, DATABASE_URL })).toEqual([
        'DATABASE_POOL_SIZE',
      ]);
    },
  );

  it('accepts 300 requests per minute when RATE_LIMIT_PER_MINUTE is absent', () => {
    expect(loadConfig({ DATABASE_URL }).rateLimit.requestsPerMinute).toBe(300);
  });

  // 0 would refuse every request.
  it.each(['', '0', '10001', '-1', '5.5', 'none'])(
    'rejects RATE_LIMIT_PER_MINUTE=%j (1 to 10000)',
    (value) => {
      expect(invalidVariables({ RATE_LIMIT_PER_MINUTE: value, DATABASE_URL })).toEqual([
        'RATE_LIMIT_PER_MINUTE',
      ]);
    },
  );

  it('ignores the variables it does not know', () => {
    const config = loadConfig({ DATABASE_URL, NODE_ENV: 'production', HOME: '/home/someone' });

    expect(Object.keys(config)).toEqual(['port', 'database', 'rateLimit']);
  });

  it('returns a frozen configuration, nested groups included', () => {
    const config = loadConfig({ DATABASE_URL });

    expect(Object.isFrozen(config)).toBe(true);
    expect(Object.isFrozen(config.database)).toBe(true);
    expect(Object.isFrozen(config.rateLimit)).toBe(true);
  });

  it('rejects a missing DATABASE_URL', () => {
    expect(invalidVariables({})).toEqual(['DATABASE_URL']);
  });

  it.each([
    ['another scheme', 'mysql://app_runtime@127.0.0.1:3306/portolens'],
    ['the postgres:// alias', 'postgres://app_runtime@127.0.0.1:5432/portolens'],
    ['something that is not a URL', 'portolens'],
    ['an empty value', ''],
  ])('rejects a DATABASE_URL with %s', (_case, value) => {
    expect(invalidVariables({ DATABASE_URL: value })).toEqual(['DATABASE_URL']);
  });

  it.each(['abc', '', ' 3000', '0x10', '3000.5', '-1', '0', '65536'])(
    'rejects PORT=%j (digits only, 1 to 65535)',
    (value) => {
      expect(invalidVariables({ PORT: value, DATABASE_URL })).toEqual(['PORT']);
    },
  );

  it('accepts the bounds of the port range', () => {
    expect(loadConfig({ PORT: '1', DATABASE_URL }).port).toBe(1);
    expect(loadConfig({ PORT: '65535', DATABASE_URL }).port).toBe(65_535);
  });

  it('lists every invalid variable, not only the first one', () => {
    const error = configErrorFor({ PORT: 'abc' });

    expect(error.issues.map((issue) => issue.variable)).toEqual(['PORT', 'DATABASE_URL']);
    expect(error.message).toContain('- PORT: ');
    expect(error.message).toContain('- DATABASE_URL: ');
  });

  it('never reveals the value of a variable, so that no secret reaches the logs', () => {
    const error = configErrorFor({
      PORT: 'port-SENTINEL',
      DATABASE_URL: 'mysql://app_runtime:password-SENTINEL@127.0.0.1:3306/portolens',
    });

    expect(error.issues).toHaveLength(2);
    expect(error.message).not.toContain('SENTINEL');
    expect(JSON.stringify(error.issues)).not.toContain('SENTINEL');
  });
});
