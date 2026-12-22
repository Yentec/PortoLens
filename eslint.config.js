// @ts-check
import js from '@eslint/js';
import { defineConfig, globalIgnores } from 'eslint/config';
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));

const USE_API_FETCH =
  'Use apiFetch or useApiPost (apps/web/src/api) instead: they check the answer against its contract.';

export default defineConfig(
  // Never lint generated or third-party output.
  globalIgnores(['**/dist/', '**/coverage/', '**/generated/']),

  // Baseline rules for every JavaScript and TypeScript file.
  js.configs.recommended,

  // Type-aware TypeScript rules: they read the types of the whole program,
  // so they catch bugs (floating promises, unsafe any) that syntax alone cannot.
  tseslint.configs.recommendedTypeChecked,
  {
    languageOptions: {
      parserOptions: {
        // Finds the nearest tsconfig.json of each file (one per app/package).
        projectService: true,
        tsconfigRootDir: __dirname,
      },
    },
  },

  // Project rules (quality only: formatting belongs to Prettier).
  {
    rules: {
      eqeqeq: ['error', 'always'],
      'no-console': 'warn',
      '@typescript-eslint/switch-exhaustiveness-check': [
        'error',
        { considerDefaultExhaustiveForUnions: false, requireDefaultForNonUnion: true },
      ],
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      // Raw SQL must go through tagged templates (bound parameters), never string-built queries.
      'no-restricted-syntax': [
        'error',
        {
          selector: 'MemberExpression[property.name=/^\\$(queryRawUnsafe|executeRawUnsafe)$/]',
          message:
            'Use the $queryRaw / $executeRaw tagged templates: unsafe raw queries enable SQL injection.',
        },
      ],
    },
  },

  // API configuration: only main.ts reads the process environment, validated at startup
  // (src/config/app-config.ts). Elsewhere, an unvalidated variable could be missing or malformed.
  {
    files: ['apps/api/src/**/*.ts'],
    ignores: ['apps/api/src/main.ts'],
    rules: {
      'no-restricted-properties': [
        'error',
        {
          object: 'process',
          property: 'env',
          message:
            'Inject AppConfig instead: main.ts validates the environment once, at startup (add the variable to src/config/app-config.ts).',
        },
      ],
    },
  },

  // React: rules of hooks (call order, dependencies) for the web app only.
  {
    files: ['apps/web/**/*.{ts,tsx}'],
    extends: [reactHooks.configs.flat.recommended],
  },

  // The API is called through apiFetch only: it checks every answer (ADR 0027).
  {
    files: ['apps/web/src/**/*.{ts,tsx}'],
    ignores: ['apps/web/src/api/api-fetch.ts'],
    rules: {
      'no-restricted-globals': ['error', { name: 'fetch', message: USE_API_FETCH }],
      'no-restricted-properties': [
        'error',
        ...['globalThis', 'window', 'self'].map((object) => ({
          object,
          property: 'fetch',
          message: USE_API_FETCH,
        })),
      ],
    },
  },

  // Plain JavaScript files (configs) are not part of any tsconfig: no type-aware rules.
  {
    files: ['**/*.{js,mjs,cjs}'],
    extends: [tseslint.configs.disableTypeChecked],
  },
);
