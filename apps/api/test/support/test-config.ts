import { type AppConfig, loadConfig } from '../../src/config/app-config.js';

/** Nothing listens on port 1: a connection is refused at once, whatever runs on the machine. */
const UNREACHABLE_DATABASE_URL = 'postgresql://unit_tests@127.0.0.1:1/no_database';

/**
 * A valid configuration for API tests. It goes through loadConfig, so it stays valid when the
 * schema changes. Without `DATABASE_URL`, the database is unreachable: a test that needs one is an
 * integration test and passes `useTestDatabase().runtimeUrl`.
 */
export function testConfig(environment: Readonly<Record<string, string>> = {}): AppConfig {
  return loadConfig({ DATABASE_URL: UNREACHABLE_DATABASE_URL, ...environment });
}
