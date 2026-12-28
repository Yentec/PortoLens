import { describe, expect, it } from 'vitest';

import { InvalidConfigError, loadConfig } from './app-config.js';

const DATABASE_URL = 'postgresql://app_runtime:runtime-password@127.0.0.1:5432/portolens';

/** The variables without a default. */
const REQUIRED = {
  DATABASE_URL,
  SMTP_URL: 'smtp://localhost:1025',
  MAIL_FROM: 'no-reply@portolens.test',
  AUTH_SECRET: 'x'.repeat(32),
  APP_ORIGIN: 'http://localhost:5173',
};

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
      ...REQUIRED,
      DATABASE_POOL_SIZE: '20',
      RATE_LIMIT_PER_MINUTE: '50',
      AUTH_RATE_LIMIT_PER_MINUTE: '5',
    });

    expect(config).toEqual({
      port: 4000,
      database: { url: DATABASE_URL, poolSize: 20 },
      rateLimit: { requestsPerMinute: 50, authenticationsPerMinute: 5 },
      mail: {
        smtp: { host: 'localhost', port: 1025, encryption: 'none', credentials: undefined },
        from: 'no-reply@portolens.test',
      },
      auth: { secret: 'x'.repeat(32) },
      appOrigin: 'http://localhost:5173',
    });
  });

  it('listens on port 3000 when PORT is absent', () => {
    expect(loadConfig(REQUIRED).port).toBe(3000);
  });

  it('opens at most 10 connections when DATABASE_POOL_SIZE is absent', () => {
    expect(loadConfig(REQUIRED).database.poolSize).toBe(10);
  });

  it.each(['', '0', '101', '-1', '5.5', 'ten'])(
    'rejects DATABASE_POOL_SIZE=%j (1 to 100)',
    (value) => {
      expect(invalidVariables({ DATABASE_POOL_SIZE: value, ...REQUIRED })).toEqual([
        'DATABASE_POOL_SIZE',
      ]);
    },
  );

  it('accepts 300 requests per minute, 10 of them to authenticate, by default', () => {
    expect(loadConfig(REQUIRED).rateLimit).toEqual({
      requestsPerMinute: 300,
      authenticationsPerMinute: 10,
    });
  });

  // 0 would refuse every request.
  describe.each(['RATE_LIMIT_PER_MINUTE', 'AUTH_RATE_LIMIT_PER_MINUTE'])('%s', (variable) => {
    it.each(['', '0', '10001', '-1', '5.5', 'none'])('rejects %j (1 to 10000)', (value) => {
      expect(invalidVariables({ [variable]: value, ...REQUIRED })).toEqual([variable]);
    });
  });

  it('ignores the variables it does not know', () => {
    const config = loadConfig({ ...REQUIRED, NODE_ENV: 'production', HOME: '/home/someone' });

    expect(Object.keys(config)).toEqual([
      'port',
      'database',
      'rateLimit',
      'mail',
      'auth',
      'appOrigin',
    ]);
  });

  it('returns a frozen configuration, nested groups included', () => {
    const config = loadConfig(REQUIRED);

    expect(Object.isFrozen(config)).toBe(true);
    expect(Object.isFrozen(config.database)).toBe(true);
    expect(Object.isFrozen(config.rateLimit)).toBe(true);
    expect(Object.isFrozen(config.mail)).toBe(true);
    expect(Object.isFrozen(config.auth)).toBe(true);
    expect(Object.isFrozen(config.mail.smtp)).toBe(true);
  });

  it('has no default for the database, the emails, the secret nor the web application', () => {
    expect(invalidVariables({})).toEqual([
      'DATABASE_URL',
      'SMTP_URL',
      'MAIL_FROM',
      'AUTH_SECRET',
      'APP_ORIGIN',
    ]);
  });

  it.each([
    ['another scheme', 'mysql://app_runtime@127.0.0.1:3306/portolens'],
    ['the postgres:// alias', 'postgres://app_runtime@127.0.0.1:5432/portolens'],
    ['something that is not a URL', 'portolens'],
    ['an empty value', ''],
  ])('rejects a DATABASE_URL with %s', (_case, value) => {
    expect(invalidVariables({ ...REQUIRED, DATABASE_URL: value })).toEqual(['DATABASE_URL']);
  });

  it.each(['', 'Portolens <no-reply@portolens.test>', 'no-reply'])(
    'rejects MAIL_FROM=%j (an address alone)',
    (value) => {
      expect(invalidVariables({ ...REQUIRED, MAIL_FROM: value })).toEqual(['MAIL_FROM']);
    },
  );

  it.each(['', 'x'.repeat(31)])('rejects AUTH_SECRET=%j (32 characters at least)', (value) => {
    expect(invalidVariables({ ...REQUIRED, AUTH_SECRET: value })).toEqual(['AUTH_SECRET']);
  });

  it.each([
    'https://app.example.test',
    'https://app.example.test:8443',
    'http://127.0.0.1:5173',
    'http://[::1]:5173',
  ])('accepts APP_ORIGIN=%j', (value) => {
    expect(loadConfig({ ...REQUIRED, APP_ORIGIN: value }).appOrigin).toBe(value);
  });

  it.each([
    ['HTTP on the network', 'http://app.example.test'],
    ['a final slash', 'https://app.example.test/'],
    ['a path', 'https://app.example.test/app'],
    ['the default port, which a browser leaves out', 'https://app.example.test:443'],
    ['upper case', 'https://App.example.test'],
    ['another scheme', 'ftp://localhost'],
    ['the origin of a file', 'null'],
    ['an empty value', ''],
  ])('rejects an APP_ORIGIN with %s', (_case, value) => {
    expect(invalidVariables({ ...REQUIRED, APP_ORIGIN: value })).toEqual(['APP_ORIGIN']);
  });

  it.each(['abc', '', ' 3000', '0x10', '3000.5', '-1', '0', '65536'])(
    'rejects PORT=%j (digits only, 1 to 65535)',
    (value) => {
      expect(invalidVariables({ PORT: value, ...REQUIRED })).toEqual(['PORT']);
    },
  );

  it('accepts the bounds of the port range', () => {
    expect(loadConfig({ PORT: '1', ...REQUIRED }).port).toBe(1);
    expect(loadConfig({ PORT: '65535', ...REQUIRED }).port).toBe(65_535);
  });

  it('lists every invalid variable, not only the first one', () => {
    const error = configErrorFor({ ...REQUIRED, PORT: 'abc', DATABASE_URL: undefined });

    expect(error.issues.map((issue) => issue.variable)).toEqual(['PORT', 'DATABASE_URL']);
    expect(error.message).toContain('- PORT: ');
    expect(error.message).toContain('- DATABASE_URL: ');
  });

  it('never reveals the value of a variable, so that no secret reaches the logs', () => {
    const error = configErrorFor({
      PORT: 'port-SENTINEL',
      DATABASE_URL: 'mysql://app_runtime:password-SENTINEL@127.0.0.1:3306/portolens',
      SMTP_URL: 'smtp://user:password-SENTINEL@host/path',
      MAIL_FROM: 'SENTINEL',
      AUTH_SECRET: 'too-short-SENTINEL',
      APP_ORIGIN: 'https://SENTINEL.example.test/',
    });

    expect(error.issues).toHaveLength(6);
    expect(error.message).not.toContain('SENTINEL');
    expect(JSON.stringify(error.issues)).not.toContain('SENTINEL');
  });
});
