# Roadmap

Implementation order of the prototype (design phase: ADRs 0000–0016). Each lot ends with something
that works, is tested and passes CI. Sizes are relative (S < M < L).

| Lot | Content                                                                                                                                            | Size | Status                |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------- | ---- | --------------------- |
| 0   | Foundations: monorepo, TypeScript, Prettier, ESLint, ADRs, API and web skeletons, tests, PostgreSQL, dependency-cruiser, CI                        | M    | Done (packages 0.2.0) |
| 1   | `packages/primitives` (`Money`, `Currency`, `CalendarDate`, time zones), API `IdGenerator` (UUIDv7), `contracts` skeleton; unit and property tests | S    | Done (packages 0.3.0) |
| 2   | Data foundation: Prisma schema and migrations (from the draft), RLS, roles script, test databases per file, schema lint tests                      | M    | Done (packages 0.4.0) |
| 3   | Platform: request context, unit of work, Problem Details, `ZodValidationPipe`, idempotency, audit, helmet, throttler, database readiness check     | M    | Next                  |
| 4   | Identity and workspace: Better Auth, sessions, guards, workspace creation with default categories                                                  | L    | To do                 |
| 5   | Accounts and categories                                                                                                                            | M    | To do                 |
| 6   | Transactions: splits, fixed charges, voiding, operation list                                                                                       | L    | To do                 |
| 7   | Transfers                                                                                                                                          | S    | To do                 |
| 8   | Refunds                                                                                                                                            | M    | To do                 |
| 9   | Dashboard (SQL read models, C14 property test, anonymised workbook fixture)                                                                        | L    | To do                 |
| 10  | Checkpoints and adjustments                                                                                                                        | S    | To do                 |
| 11  | Security and GDPR: TOTP, sessions management, security events, export and erasure (as `app_maintenance`), CSP                                      | M    | To do                 |
| 12  | Release: hosting check, deployment, restore drill, monitoring, end-to-end suite                                                                    | M    | To do                 |

Milestones: M1 after lot 9 (replaces the workbook's core locally), M2 after lot 10 (reconciled with
bank statements), M3 after lot 12 (ready for first users).

## Lot 0 outcome

- Versions: root, `@portolens/api` and `@portolens/web` at 0.2.0.
- SWC was not needed: Vite 8's Oxc emits decorator metadata when configured (ADR 0003 policy).

## Lot 1 outcome

- Versions: root and every workspace at 0.3.0 (`@portolens/api` 0.3.1 after the test timeout fix);
  `@portolens/primitives` and `@portolens/contracts` created.
- `primitives`: `Currency` (EUR only, M4), `Money` (decimal.js, no rounding, M2), `CalendarDate`,
  `isTimeZone`, `PrimitiveError` with stable codes; unit and property tests (fast-check, oracles:
  bigint cents, UTC `Date`, Temporal).
- `contracts`: health response schema and `ERROR_CODES`; the web app validates API responses
  (ADR 0018) and fails type-checking when an error code has no translation.
- Workspace packages are consumed from their sources through the `@portolens/source` export
  condition and from `dist/` at runtime (see CLAUDE.md pitfalls).
- Departures from the plan:
  - `today(timeZone)` became the pure `CalendarDate.fromInstant(instant, timeZone)`; the `Clock`
    port (lot 3) will provide `today()`. "Today" stays in the workspace time zone (ADR 0005).
  - The UUIDv7 generator lives in the API (`IdGenerator` port in the platform module, `uuid`
    adapter), not in `primitives` (ADR 0002, ADR 0011). Node's `crypto.randomUUIDv7()` was
    rejected: it is not monotonic within one millisecond.
  - `Money` has no cross-currency check: unreachable while EUR is the only currency. It must be
    added to `add`, `subtract`, `compare` and `equals` together with a second currency.
  - `isTimeZone` rejects fixed UTC offsets (`+01:00`): they ignore daylight saving time.
- To watch:
  - The first `Test.createTestingModule(...).compile()` of an API test file takes about 150 ms but
    exceeded Vitest's 5 s timeout twice locally, during machine-wide slowdowns (web tests took
    13 s instead of 1.7 s). Not reproduced in isolation. API test and hook timeouts are now 15 s
    (`apps/api/vitest.config.ts`); lot 2 integration tests may need more.
  - 9 moderate npm audit findings in the ESLint toolchain (`minimatch`, dev only). Fixed by the
    Dependabot update of PR #5.

## Lot 2 outcome

- Versions: root and every workspace at 0.4.0.
- Prisma 7.10.1 (`prisma`, `@prisma/client`, `@prisma/adapter-pg`), `pg` and `@types/pg` 8.23.1;
  client generated into `apps/api/src/generated/prisma`.
- Roles script `apps/api/prisma/roles.sql`, applied by `npm run db:roles` (idempotent):
  `app_migrator` owns the schema and the `public` schema, `app_runtime` has DML only and no
  `BYPASSRLS`, `app_maintenance` exists but stays `NOLOGIN` until lot 11.
- Migrations: `init` (generated), `ledger_constraints` (CHECKs, partial and expression indexes,
  deferred structure trigger, append-only audit log), `rls_and_grants` (RLS enabled and forced on
  the 10 workspace tables, a user also reads their own memberships through `app_user_id()`, no RLS
  on `user`),
  `revoke_workspace_delete`, `revoke_user_delete`. Each one runs in a single transaction.
- Integration tests (`*.int.spec.ts`, ADR 0015): a template database migrated once per run, one
  clone per test file, real `COMMIT`s as `app_runtime`. They cover every constraint of the ledger
  (with a completeness check against the catalog), the deferred structure trigger, the audit log,
  tenant isolation on every workspace table, and a schema lint on `pg_catalog`.
- `npm run db:drift` replays the migrations in a shadow database (`npm run db:shadow`) and fails
  when they do not produce `schema.prisma`. `npm run verify` now needs the database; CI runs a
  `postgres:18.7` service in the same order as ADR 0015.
- The design draft is superseded: only its C14 query stays, until lot 9.
- Departures from the plan:
  - `app_runtime` cannot delete a workspace or a user (two extra migrations). `ON DELETE CASCADE`
    runs with the owner's rights, so deleting a workspace would have erased its append-only audit
    log. Erasure goes through `app_maintenance` (ADR 0009: GDPR purge), in lot 11.
  - The database readiness check moves to lot 3: the API has no database connection yet, and the
    check belongs with the Prisma service, the configuration validated at startup and the unit of
    work.
  - The Prisma client is generated inside `src/` (not `apps/api/generated/`) so that `nest build`
    emits it; the API `postbuild` imports the built client to catch errors hidden by `@ts-nocheck`.
  - `pg` came with the roles step (step 2), not the Prisma toolchain step: scripts and tests use it
    directly.
- To watch:
  - 3 high npm audit findings (`prisma`, `@prisma/config`, `effect`) for one ReDoS advisory in
    `effect`, used by the Prisma 7 CLI (dev only); `npm audit fix --force` would downgrade Prisma
    to 6. Wait for a Prisma release.
  - 2 low findings in `minimatch` 11.0.9 through `@nestjs/cli` (dev only); the suggested fix
    downgrades the CLI.
  - `cross-spawn` was updated by hand in the lock file (7.0.6 → 7.1.2) for a critical advisory.
  - Dependabot updates neither the PostgreSQL image of `compose.yaml` nor the service image of
    `.github/workflows/ci.yml`.
  - `app_runtime` keeps `TEMPORARY` on the database (temporary tables are harmless once functions
    pin their `search_path`).
  - Tests are named after invariant identifiers (`O2`, `R1`, `K1`…) that the ADRs do not define,
    except C14. Define them before lot 5 uses them in the domain.
