import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'prisma/config';

// Prisma 7 no longer loads .env files. Locally, the variables live in the repository-root .env
// (shared with compose.yaml); CI has no .env and sets them in the environment instead.
// Variables already set in the environment take precedence over the file.
const envFile = fileURLToPath(new URL('../../.env', import.meta.url));
if (existsSync(envFile)) {
  process.loadEnvFile(envFile);
}

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  datasource: {
    // Migrations run as app_migrator, the schema owner (ADR 0009); the application and the tests
    // use DATABASE_URL (app_runtime). Not `env()` from prisma/config: it throws when the variable
    // is missing, which would break `prisma generate` (postinstall, CI) although generating the
    // client never connects. Commands that connect fail on the empty URL instead.
    url: process.env['DATABASE_MIGRATOR_URL'] ?? '',
  },
});
