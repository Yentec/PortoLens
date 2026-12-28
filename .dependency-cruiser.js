// Architecture rules checked in CI (ADR 0002, ADR 0011).
// Each rule name appears in the error output: read its comment to know why it exists.

const API_MODULES = '^apps/api/src/modules';
const TEST_FILES = '[.](spec|test)[.]tsx?$|^apps/[^/]+/(test|src/test)/';

/** @type {import('dependency-cruiser').IConfiguration} */
export default {
  forbidden: [
    {
      name: 'no-circular',
      comment: 'Circular imports make initialisation order fragile and hide bad boundaries.',
      severity: 'error',
      from: {},
      to: { circular: true },
    },
    {
      name: 'no-unresolvable',
      comment: 'Every import must resolve to a real file or installed package.',
      severity: 'error',
      from: {},
      to: { couldNotResolve: true },
    },
    {
      name: 'web-not-to-api',
      comment:
        'The web app talks to the API over HTTP only; shared types go through packages/contracts.',
      severity: 'error',
      from: { path: '^apps/web/' },
      to: { path: '^apps/api/' },
    },
    {
      name: 'api-not-to-web',
      comment: 'The API never depends on the web app.',
      severity: 'error',
      from: { path: '^apps/api/' },
      to: { path: '^apps/web/' },
    },
    {
      name: 'packages-not-to-apps',
      comment: 'Shared packages are dependencies of the apps, never the other way round.',
      severity: 'error',
      from: { path: '^packages/' },
      to: { path: '^apps/' },
    },
    {
      name: 'primitives-not-to-contracts',
      comment:
        'Contracts depend on primitives, never the other way round: primitives stay free of HTTP ' +
        'and Zod, so the domain can use them (ADR 0002).',
      severity: 'error',
      from: { path: '^packages/primitives/' },
      to: { path: '^packages/contracts/' },
    },
    {
      name: 'domain-is-pure',
      comment:
        'A domain layer depends only on its own module domain, packages/primitives and decimal.js: ' +
        'no NestJS, no Prisma, no HTTP, no contracts, no Node.js built-ins (ADR 0011).',
      severity: 'error',
      from: { path: `${API_MODULES}/([^/]+)/domain/` },
      to: {
        pathNot: [
          `${API_MODULES}/$1/domain/`,
          '^packages/primitives/',
          '(^|/)node_modules/decimal[.]js/',
        ],
      },
    },
    {
      name: 'application-not-to-outer-layers',
      comment: 'Use cases depend on ports, never on infrastructure or HTTP code (ADR 0011).',
      severity: 'error',
      from: { path: `${API_MODULES}/[^/]+/application/` },
      to: { path: `${API_MODULES}/[^/]+/(infrastructure|http)/` },
    },
    {
      name: 'infrastructure-not-to-http',
      comment: 'Persistence code never depends on controllers.',
      severity: 'error',
      from: { path: `${API_MODULES}/[^/]+/infrastructure/` },
      to: { path: `${API_MODULES}/[^/]+/http/` },
    },
    {
      name: 'no-cross-module-internals',
      comment:
        'A module uses another module only through its application services or its NestJS module file, ' +
        'never through its domain or infrastructure layers (ADR 0011).',
      severity: 'error',
      from: { path: `${API_MODULES}/([^/]+)/` },
      to: {
        path: `${API_MODULES}/[^/]+/(domain|infrastructure)/`,
        pathNot: `${API_MODULES}/$1/`,
      },
    },
    {
      name: 'no-cross-module-http',
      comment:
        'Only the HTTP layer of a module may use the HTTP layer of another, ' +
        'and only the shared building blocks of platform (createZodDto, ADR 0022).',
      severity: 'error',
      from: { path: `${API_MODULES}/([^/]+)/`, pathNot: `${API_MODULES}/[^/]+/http/` },
      to: { path: `${API_MODULES}/[^/]+/http/`, pathNot: `${API_MODULES}/$1/` },
    },
    {
      name: 'http-only-to-platform-http',
      comment:
        'The HTTP layer of a module may use the HTTP building blocks of platform, ' +
        'never the HTTP layer of another business module (ADR 0011, ADR 0022).',
      severity: 'error',
      from: { path: `${API_MODULES}/([^/]+)/http/` },
      to: {
        path: `${API_MODULES}/[^/]+/http/`,
        pathNot: [`${API_MODULES}/$1/`, `${API_MODULES}/platform/http/`],
      },
    },
    {
      name: 'auth-tables-only-for-identity',
      comment:
        'AuthDatabase works outside of the unit of work, on tables without Row-Level Security: ' +
        'only the identity module may use it (ADR 0032).',
      severity: 'error',
      from: { path: '^apps/api/src/', pathNot: `${API_MODULES}/(identity|platform)/` },
      to: { path: `${API_MODULES}/platform/application/auth-database[.]ts$` },
    },
    {
      name: 'ledger-not-to-workspace',
      comment:
        'The creation of a workspace calls the ledger, never the other way round: the ledger knows ' +
        'its workspace from the request context, and reads its settings in the database (ADR 0035).',
      severity: 'error',
      from: { path: `${API_MODULES}/ledger/` },
      to: { path: `${API_MODULES}/workspace/` },
    },
    {
      name: 'ledger-and-reporting-independent',
      comment: 'Reporting reads ledger tables in SQL; neither module imports the other (ADR 0011).',
      severity: 'error',
      from: { path: `${API_MODULES}/(ledger|reporting)/` },
      to: { path: `${API_MODULES}/(ledger|reporting)/`, pathNot: `${API_MODULES}/$1/` },
    },
    {
      name: 'no-test-code-in-production',
      comment: 'Production code never imports tests or test helpers.',
      severity: 'error',
      from: { path: '^apps/[^/]+/src/', pathNot: TEST_FILES },
      to: { path: TEST_FILES },
    },
    {
      name: 'api-not-to-dev-dependencies',
      comment:
        'The API is deployed without devDependencies: production code must only use dependencies. ' +
        '(The web app is bundled at build time, so this does not apply to it.)',
      severity: 'error',
      from: { path: '^apps/api/src/', pathNot: TEST_FILES },
      to: { dependencyTypes: ['npm-dev'] },
    },
  ],
  options: {
    // Generated code inside src/ (Prisma client) stays in the graph, so importing it is still
    // checked (a domain must not), but its own imports are not followed.
    doNotFollow: { path: ['node_modules', '^apps/[^/]+/src/generated/'] },
    exclude: { path: '^(apps|packages)/[^/]+/(dist|coverage|generated)/' },
    // Also check type-only imports: a domain must not even reference Prisma types.
    tsPreCompilationDeps: true,
    // Resolve packages through their "exports" map, like Node.js and Vite do
    // (ESM-only packages such as vite cannot be resolved otherwise).
    // '@portolens/source' points workspace packages to their sources, which exist before any build.
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['@portolens/source', 'import', 'require', 'node', 'default'],
    },
  },
};
