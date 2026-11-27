import { defaultServerConditions } from 'vite';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Workspace packages (@portolens/primitives) are read from their TypeScript sources, not from
  // dist/. Setting conditions replaces the defaults, so they are kept explicitly.
  ssr: {
    resolve: {
      conditions: ['@portolens/source', ...defaultServerConditions],
    },
  },
  test: {
    include: ['src/**/*.spec.ts'],
    environment: 'node',
    restoreMocks: true,
  },
});
