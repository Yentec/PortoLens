import { defaultServerConditions } from 'vite';
import { defineConfig } from 'vitest/config';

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
    include: ['src/**/*.spec.ts', 'test/**/*.spec.ts'],
    environment: 'node',
    restoreMocks: true,
  },
});
