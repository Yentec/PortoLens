import { randomBytes } from 'node:crypto';

import { type AppConfig, loadConfig } from '../../src/config/app-config.js';

/** Nothing listens on port 1: a connection is refused at once, whatever runs on the machine. */
const UNREACHABLE_DATABASE_URL = 'postgresql://unit_tests@127.0.0.1:1/no_database';

/** Another one for each run: nothing signed by a test outlives it. */
const AUTH_SECRET = randomBytes(32).toString('base64');

/**
 * A valid configuration for API tests. It goes through loadConfig, so it stays valid when the
 * schema changes. Without `DATABASE_URL`, the database is unreachable: a test that needs one is an
 * integration test and passes `useTestDatabase().runtimeUrl`.
 *
 * The rate limits are out of reach: all the requests of a test file come from one address, and they
 * must not fail because there are many. The tests of a limit set their own.
 */
export function testConfig(environment: Readonly<Record<string, string>> = {}): AppConfig {
  return loadConfig({
    DATABASE_URL: UNREACHABLE_DATABASE_URL,
    RATE_LIMIT_PER_MINUTE: '10000',
    AUTH_RATE_LIMIT_PER_MINUTE: '10000',
    // Never used by startTestApp, which records the emails; unreachable like the database.
    SMTP_URL: 'smtp://127.0.0.1:1',
    MAIL_FROM: 'no-reply@portolens.test',
    AUTH_SECRET,
    APP_ORIGIN: 'http://localhost:5173',
    ...environment,
  });
}
