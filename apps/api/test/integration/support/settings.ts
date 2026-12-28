/** Values that global-setup.ts hands over to the test files. */

/** Databases named `<database>_test_*` belong to the tests, which drop them without asking. */
export const TEST_SUFFIX = '_test_';

export interface TestDatabaseSettings {
  /** Creates and drops the databases. Never used by the tests themselves. */
  readonly adminUrl: string;
  readonly ownerUrl: string;
  readonly runtimeUrl: string;
  /** The database of each test file, by the path of the file. */
  readonly databases: Readonly<Record<string, string>>;
}

declare module 'vitest' {
  export interface ProvidedContext {
    testDatabases: TestDatabaseSettings;
  }
}

/** The same connection URL, for another database of the server. */
export function databaseUrl(url: string, database: string): string {
  const result = new URL(url);
  result.pathname = `/${encodeURIComponent(database)}`;
  return result.href;
}
