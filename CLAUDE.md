# Portolens — instructions for Claude Code

Multi-user SaaS for personal finance and wealth management, built as a modular monolith.
The prototype reproduces the financial core of a personal Excel workbook (accounts, transactions,
transfers, refunds, checkpoints, dashboard), then grows optional modules.

- **Architecture decisions**: `docs/adr/` (index in `docs/adr/README.md`). Read the ADRs of the area
  you touch before changing it. Never contradict an accepted ADR: propose a new ADR instead (ADR 0000).
- **Roadmap and current status**: `docs/roadmap.md`. Update it at the end of each lot.
- **Data model**: `apps/api/prisma/schema.prisma` and its migrations (rules in
  `.claude/rules/database.md`). The design draft is superseded (`docs/design/data-model-draft/`).

## Working with the developer

The developer is a fullstack TypeScript developer who wants to understand every decision, not only
receive code. These rules apply to every task.

- **Talk to the developer in French.** Everything written in the repository is in English (code,
  comments, tests, commit messages, docs). Only UI text exists in both languages, through i18next.
- **One step at a time.** Before coding, explain the plan, the options considered and the trade-offs,
  and recommend one. Stop at the end of each step and wait for validation before the next one.
- **Git**: never commit, push, merge, rebase or delete a branch without explicit approval.
  - Work outside `main`. At the start of a lot, give the branch command:
    `git switch -c feat/lot-NN-<topic>` (one branch per lot; `fix/…`, `docs/…`, `chore/…` otherwise).
  - Split the work into successive commits. For each commit give: the files changed, the commit
    message in Conventional Commits format `<type>(<scope>): <subject>` with a bullet-list body, and
    the verification steps with their expected results.
  - Before each commit, remind the developer to bump the version of every touched `package.json`:
    `npm version x.y.z --no-git-tag-version` (add `-w @portolens/<name>` for a workspace).
    Patch bump per commit during a lot; at the end of a lot, the root and every workspace move to the
    next minor (`0.N.0`), touched or not: they keep the same number.
- **Definition of done** for a step: `npm run verify` passes, every new rule has a test, error codes
  are translated (en + fr), ADRs and `docs/roadmap.md` are up to date.
- **Dependencies** (ADR 0003): add one only for a real gain and if actively maintained. Check the
  latest stable version first, pin it exactly (`save-exact`), and say why it is needed. Keep one
  version of a shared tool across workspaces (vite, vitest, typescript).

## Commands (run from the repository root)

| Command                                                  | Purpose                                                                                            |
| -------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `npm run verify`                                         | Every check, tests and build. Needs the database and its shadow (`db:up`, `db:roles`, `db:shadow`) |
| `npm test` / `npm test -w @portolens/api`                | Tests without a database / one workspace                                                           |
| `npm run test:integration`                               | `*.int.spec.ts` of the API, on real databases (`db:up`)                                            |
| `npm run typecheck`, `npm run lint`, `npm run lint:deps` | Individual checks                                                                                  |
| `npm run format`                                         | Prettier (never format by hand)                                                                    |
| `npm run dev:api` / `npm run dev:web`                    | API on :3000 (loads the root `.env`), web on :5173 (Vite proxies `/api`)                           |
| `npm run db:up` / `db:down` / `db:psql` / `db:logs`      | Local PostgreSQL 18 and Mailpit, http://localhost:8025 (docker compose, reads `.env`)              |
| `npm run db:generate`                                    | Prisma client (also on install and first step of `verify`)                                         |
| `npm run db:roles`                                       | Create or update the PostgreSQL roles (idempotent, ADR 0009)                                       |
| `npm run db:shadow`                                      | Create the shadow database of `migrate dev` and `db:drift` (after `db:roles`)                      |
| `npm run db:migrate:new -- --name <name>`                | Write the next migration from the schema, without applying it                                      |
| `npm run db:migrate` / `db:migrate:status`               | Apply pending migrations (`migrate deploy`) / show their state                                     |
| `npm run db:drift`                                       | Fail when the migrations, replayed in the shadow database, do not produce `schema.prisma`          |

## Repository layout

```
apps/api            @portolens/api — NestJS 12 (ESM), Vitest + supertest
apps/web            @portolens/web — React 19 + Vite 8, Tailwind 4, Base UI, i18next, TanStack, Vitest + jsdom
packages/primitives @portolens/primitives — Money, Currency, CalendarDate, time zones (decimal.js)
packages/contracts  @portolens/contracts — Zod HTTP schemas and error codes shared by api and web
docs/adr            architecture decision records
docs/invariants.md  register of the invariants (`O2`, `K1`…) that tests are named after
.github/workflows   CI (single job mirroring `npm run verify`)
compose.yaml        local PostgreSQL 18.7 and Mailpit (emails)
```

Toolchain: Node 26 (`.nvmrc`), npm 11 workspaces, TypeScript 6.0 (not 7: typescript-eslint
supports `< 6.1`), ESLint 10 type-aware, Prettier, dependency-cruiser, Dependabot (the updates that an
ADR refuses, TypeScript 6.1+ and Prisma 8, are under `ignore` in `.github/dependabot.yml`).

## Conventions

- **Modules**: `apps/api/src/modules/<module>/{domain,application,infrastructure,http}`. Boundaries
  are enforced by `.dependency-cruiser.js`: fix the code, never loosen a rule without an ADR.
- **Imports**: API relative imports end with `.js` (NodeNext); web imports have no extension.
- **NestJS DI**: never `import type` a class that is injected (decorator metadata would be lost).
- **Money**: never floating point. Amounts are signed from the account's point of view, stored as
  `NUMERIC(19,4)`, `Money` value object (decimal.js) in code, decimal strings in the API.
- **Dates**: business dates are calendar dates (`YYYY-MM-DD`, `CalendarDate`), never a local `Date`;
  instants are UTC `timestamptz`. "Today" is computed in the workspace time zone (ADR 0005).
- **IDs**: UUIDv7 generated by the application.
- **Errors**: the backend returns stable `code`s (Problem Details, RFC 9457), never display text;
  the frontend translates them.
- **Tenancy**: every business row has `workspace_id`; repositories read it from the request context
  only, never from the request (ADR 0009).
- **Tests**: Vitest with explicit imports. The name of a test starts with the invariant that it covers
  (`O2: …`), listed in `docs/invariants.md`: a new rule joins it with its first test (ADR 0037, checked
  by `apps/api/test/invariants.spec.ts`). No logging with `console` (use the NestJS `Logger`).
  Valid tests print nothing: a test that causes a warning spies on it and checks it.
- **Security**: no secrets in the repository (`.env` is ignored; document variables in
  `.env.example`). **Personal financial data (the Excel workbook, bank exports) never enters the
  repository**; only anonymised fixtures under a `fixtures/` folder.

## Pitfalls already met (do not rediscover them)

- A brand-new workspace must be registered with a plain `npm install` before
  `npm install -w <workspace> <packages>` records dependencies.
- Internal workspace dependencies (`@portolens/*`) are declared as `"*"`, by hand: `save-exact`
  would pin the current version, and after the next version bump npm would look the name up on
  the public registry (install failure or dependency confusion).
- Workspace packages export their sources under the `@portolens/source` condition and `dist/`
  otherwise. Any tool that resolves them must know the condition: `tsconfig.base.json`,
  dependency-cruiser, Node test configs in `ssr.resolve.conditions` (api, packages), and the web
  app in `resolve.conditions` of `vite.config.ts` (client conditions, also used by Vitest with
  jsdom). Node.js does not: at runtime the API loads `dist/`, which is why the root `workspaces`
  list `packages/*` first (they build first).
- Vitest (Vite 8 / Oxc) emits decorator metadata only because `apps/api/vitest.config.ts` sets
  `oxc.decorator`; `apps/api/test/toolchain.spec.ts` guards it.
- `fetch` does not reject on HTTP errors: always check `response.ok`.
- dependency-cruiser stops on a missing folder: add `packages` to `lint:deps` when it exists.
- Prisma defaults foreign keys to `ON UPDATE CASCADE`: always set `onUpdate`/`onDelete` explicitly.
- Prisma does not run a migration in one transaction: wrap each new migration in `BEGIN`/`COMMIT`.
  PL/pgSQL functions pin their `search_path` (a temporary table could shadow the tables they read).
- Deferred constraint triggers never run on `ROLLBACK`: integration tests commit for real, one
  database per test file, connected as `app_runtime` (a superuser bypasses RLS). See ADR 0015.
  Use `useTestDatabase()` (`apps/api/test/integration/support/`): `asOwner` prepares data and needs
  a workspace context too (RLS is forced), `asRuntime` runs the tested SQL.
- Databases named `<database>_test_*` belong to the integration tests, which drop them on every run.
- PostgreSQL answers `ROLLBACK` to a `COMMIT` sent after a failed statement, without any error:
  never swallow an SQL error inside a transaction.
- Prisma stays on version 7: Better Auth 1.7 accepts Prisma 5 to 7, while the npm `latest` tag of
  `prisma` points to 8 (ADR 0029). Always install an explicit version (`prisma@7.x.y`), and
  keep `prisma`, `@prisma/client` and `@prisma/adapter-pg` on the same version.
- The Prisma client is generated into `apps/api/src/generated/prisma` (inside `rootDir`, so
  `nest build` emits it). Its files are `@ts-nocheck`: type-checking never sees an error there,
  which is why the API `postbuild` imports the built client with Node.js.
- Prisma 7 does not read `.env`: `apps/api/prisma.config.ts` loads the root `.env` itself. Do not
  use `env()` from `prisma/config` there: it fails `prisma generate` when a variable is missing.
- `apps/api/scripts/` runs with Node.js type stripping, without a build: erasable syntax only,
  `.ts` in relative imports, `import type` for types (own `tsconfig.json`, ADR 0017).
- `new URL()` keeps the user and password of a connection URL percent-encoded: decode them before
  use (`scripts/role-credentials.ts`).
- Dependabot waits until a version is 7 days old, `npm install` does not: a manual update brings indirect packages
  published the day before. Add `--before=<date 7 days ago>`, then read the versions that change in
  `package-lock.json`: it may also move a locked package back.
- The `main` ruleset requires the CI job by its name: renaming the job in `ci.yml` leaves the
  pull request waiting for the old name until the ruleset is updated on GitHub.
- Dependabot updates neither `compose.yaml` nor the service image of `ci.yml`: bump the
  `postgres` image by hand, in both files at once, and the `mailpit` one in `compose.yaml`.
- A counter-test must fail on the assertion that guards the rule. A failure to compile or to start
  proves nothing: rewrite the break until the expected test fails for the expected reason.
- Several test runs in parallel slow the machine enough to exceed the 15 s timeout of the API tests
  (Nest module compilation): run at most the three groups of `verify` (checks, unit tests,
  database) at once.
- Vitest hides what passing tests print when an agent runs it: add `--reporter=default` to see the
  warnings that the developer sees.
- The databases of the integration tests are all created before the first test and dropped after the last
  one (`global-setup.ts`): doing it in between made tests of other files fail at random.
- `http proxy error … ECONNREFUSED` in Vite means that the API is not listening yet: it is compiling.
- `dev:api` builds the API, not the packages that it loads from their `dist/`. After a change in `packages/`, it
  may fail with a missing export: build them (`npm run build`), then start it again.
- Stop `dev:api` and `dev:web` before `npm run verify`: its build rewrites the `dist/` that they use, and the load
  makes integration tests exceed their timeout, on a different file each time.
- jsdom has neither layout nor a pointer at rest: a message that appeared under a still mouse never went away,
  and only a real browser showed it. Look at what depends on the pointer, a position or a duration there.
- API and web pitfalls live at the end of `.claude/rules/api.md` and
  `.claude/rules/web.md`.
- SQL rules found while writing the migrations and the integration tests (RLS, privileges,
  `public."line"`) live in `.claude/rules/database.md`.
