import { type AppConfig, loadConfig } from '../../src/config/app-config.js';

/**
 * A valid configuration for API tests that do not use the database. It goes through loadConfig,
 * so it stays valid when the schema changes. The database URL names no real database: a test
 * that tried to connect would fail instead of reaching the development data.
 */
export function testConfig(): AppConfig {
  return loadConfig({
    DATABASE_URL: 'postgresql://unit_tests@127.0.0.1:5432/portolens_no_database_in_unit_tests',
  });
}
