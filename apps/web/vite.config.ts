import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defaultClientConditions, defineConfig } from 'vite';

const API_ORIGIN = 'http://localhost:3000';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    // Workspace packages (@portolens/*) are bundled from their TypeScript sources, in development,
    // tests and production builds alike: the web app never needs their dist/. Setting conditions
    // replaces the defaults, so they are kept explicitly.
    conditions: ['@portolens/source', ...defaultClientConditions],
  },
  build: {
    // The first versions with `light-dark()` (ADR 0042). For older ones, it would be translated in a way that
    // gives one version to the whole page, while the menu may be dark beside a light page (ADR 0044).
    cssTarget: ['chrome123', 'edge123', 'firefox120', 'safari17.5'],
    rolldownOptions: {
      output: {
        // The libraries change less often than the application: browsers keep their files after an update.
        codeSplitting: {
          groups: [
            {
              name: 'react',
              test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/,
              priority: 1,
            },
            { name: 'base-ui', test: /node_modules[\\/]@(base-ui|floating-ui)[\\/]/, priority: 1 },
            { name: 'libraries', test: /node_modules/ },
          ],
        },
      },
    },
  },
  server: {
    port: 5173,
    strictPort: true,
    // Same-origin in development (ADR 0013): the browser only talks to Vite,
    // which forwards /api/* to the NestJS API. No CORS, cookies work as in production.
    proxy: {
      '/api': { target: API_ORIGIN, changeOrigin: false },
    },
  },
});
