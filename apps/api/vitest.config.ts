import { defaultServerConditions } from 'vite';
import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  // Workspace packages (@portolens/*) are read from their TypeScript sources, not from dist/
  // (export condition defined in each package.json). Node tests run in Vite's server
  // environment; setting conditions replaces the defaults, so they are kept explicitly.
  ssr: {
    resolve: {
      conditions: ['@portolens/source', ...defaultServerConditions],
    },
  },
  // NestJS resolves constructor dependencies from decorator metadata.
  // Vite's built-in Oxc transformer emits it when configured explicitly (no extra plugin needed).
  oxc: {
    decorator: {
      legacy: true,
      emitDecoratorMetadata: true,
    },
  },
  test: {
    environment: 'node',
    restoreMocks: true,
    // The first NestJS module compilation of a test file takes about 150 ms but went past the
    // 5 s default twice when the whole machine slowed down. 15 s absorbs such slowdowns and
    // still fails fast on a real hang.
    testTimeout: 15_000,
    hookTimeout: 15_000,
    // Two projects (ADR 0015): `npm test` never needs a database, `npm run test:integration` does.
    // `extends: true` inherits everything above.
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          include: ['src/**/*.spec.ts', 'test/**/*.spec.ts', 'scripts/**/*.spec.ts'],
          exclude: [...configDefaults.exclude, '**/*.int.spec.ts'],
        },
      },
      {
        extends: true,
        test: {
          name: 'integration',
          include: ['test/integration/**/*.int.spec.ts'],
          globalSetup: ['test/integration/support/global-setup.ts'],
        },
      },
    ],
  },
});
