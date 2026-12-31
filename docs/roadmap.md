# Roadmap

Implementation order of the prototype (design phase: ADRs 0000–0016). Each lot ends with something
that works, is tested and passes CI. Sizes are relative (S < M < L).

| Lot | Content                                                                                                                                            | Size | Status                |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------- | ---- | --------------------- |
| 0   | Foundations: monorepo, TypeScript, Prettier, ESLint, ADRs, API and web skeletons, tests, PostgreSQL, dependency-cruiser, CI                        | M    | Done (packages 0.2.0) |
| 1   | `packages/primitives` (`Money`, `Currency`, `CalendarDate`, time zones), API `IdGenerator` (UUIDv7), `contracts` skeleton; unit and property tests | S    | Done (packages 0.3.0) |
| 2   | Data foundation: Prisma schema and migrations (from the draft), RLS, roles script, test databases per file, schema lint tests                      | M    | Done (packages 0.4.0) |
| 3   | Platform: request context, unit of work, Problem Details, `ZodValidationPipe`, idempotency, audit, helmet, throttler, database readiness check     | M    | Done (packages 0.5.0) |
| 4   | Identity and workspace: Better Auth, sessions, guards, workspace creation with default categories                                                  | L    | Done (packages 0.6.0) |
| 5   | Accounts and categories                                                                                                                            | M    | Done (packages 0.7.0) |
| 6   | Transactions: splits, fixed charges, voiding, operation list                                                                                       | L    | Done (packages 0.8.0) |
| 7   | Transfers                                                                                                                                          | S    | To do                 |
| 8   | Refunds                                                                                                                                            | M    | To do                 |
| 9   | Dashboard (SQL read models, C14 property test, anonymised workbook fixture)                                                                        | L    | To do                 |
| 10  | Checkpoints and adjustments                                                                                                                        | S    | To do                 |
| 11  | Security and GDPR: TOTP, sessions management, security events, export and erasure (as `app_maintenance`), CSP                                      | M    | To do                 |
| 12  | Release: hosting check, `trust proxy` (mandatory, 0026), HSTS review (0025), deployment, restore drill, monitoring, end-to-end suite               | M    | To do                 |

Milestones: milestone 1 after lot 9 (replaces the workbook's core locally), milestone 2 after lot 10
(reconciled with bank statements), milestone 3 after lot 12 (ready for first users).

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
    `effect`, used by the Prisma 7 CLI (not loaded by the API, but installed in production: see
    lot 3); `npm audit fix --force` would downgrade Prisma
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

## Lot 3 outcome

- Versions: root and every workspace at 0.5.0.
- Dependencies: `zod` 4.6.7 in the API (same version as `contracts`), `helmet` 9.0.0,
  `@nestjs/throttler` 6.8.0.
- API platform, one ADR per decision (0019–0026):
  - configuration validated at startup, errors that name variables and never their values;
  - Problem Details for every error, `DomainError` → 422, unknown errors → 500; neither the body nor
    the log ever holds an error message (libraries copy values into them);
  - `PrismaService` (pool and timeouts), `GET /api/health/ready` (503 without the database);
  - request identifier in `X-Request-Id`, `RequestLogger`, access log by route template;
  - unit of work: one transaction per request with a tenant, read-only for `GET`, committed before
    the response; `CurrentTransaction` for repositories; `Clock` port and `FixedClock`;
  - `ZodValidationPipe` and `createZodDto`: an input without a Zod DTO is a bug (500);
  - idempotency keys on every `POST` with a tenant, committed with the writes;
  - `AuditLog` port, written in the transaction of the request;
  - security headers (CSP of a JSON API, `no-store`) and one rate limit counter per IP address.
- Web: `apiFetch` checks every answer and tells three failures apart; `useApiPost` keeps one
  idempotency key per intent and shares a double click (ADR 0027); ESLint forbids `fetch`
  elsewhere.
- Departures from the plan:
  - Use cases do not open the unit of work: a global interceptor does, so that the idempotency key
    is committed with the writes. `UnitOfWork`, `CurrentTransaction` and `AuditLog` join the
    ports of ADR 0011.
  - The idempotency codes follow the IETF draft: `IDEMPOTENCY_KEY_INVALID` (400, missing or
    malformed) and `IDEMPOTENCY_KEY_IN_USE` (409) instead of `…_MISSING` and `…_IN_PROGRESS`.
  - A fix commit stores every response whose transaction commits, whatever its status: storing
    2xx only would let a request write twice.
  - dependency-cruiser lets the HTTP layer of a module use `platform/http` (ADR 0022).
  - The rate limit counts per address for all routes together: the library counts per route by
    default.
- Deferred:
  - Lot 4: text holding a NUL character (`\u0000`) answers 500 instead of 400 (PostgreSQL refuses
    it in `text` and `jsonb`); idempotency of `POST` without a tenant (workspace creation,
    sign-in); 400 or 404 for a malformed identifier in a path; `Origin` check and the rate limits of
    authentication.
  - Lot 5: `ETag` and `If-Match`, including the `ETag` of a replayed response (ADR 0023).
  - Lot 11: purge of expired idempotency keys, CSP of the web application.
  - Lot 12: `trust proxy` (mandatory before going online, ADR 0026), HSTS review (ADR 0025),
    the HTML 404 that Express answers outside `/api`.
- To watch:
  - npm audit: the 5 findings of lot 2 remain; Prisma 7.10.1, the latest stable release, still
    pins the vulnerable `effect`. The Prisma CLI is an optional peer dependency of
    `@prisma/client`: `npm ci --omit=dev` installs it. Keep it out of the production image
    (lot 12).
  - API tests that compile a Nest module exceeded their 15 s timeout once, with five test runs in
    parallel on the machine; not reproduced alone.
  - Invariant identifiers (`O2`, `R1`, `K1`…) are still to be defined before lot 5.

## Lot 4 outcome

- Versions: root and every workspace at 0.6.0.
- Dependencies: `better-auth` 1.7.32, `nodemailer` 11.4.1, `@tanstack/react-router` 1.171.0, and Mailpit
  1.35.1 in `compose.yaml`.
- API, one ADR per decision (0028–0035):
  - text that PostgreSQL cannot store answers 400, a malformed identifier in a path 404;
  - Better Auth behind our own routes: argon2id, session tokens stored hashed, `__Host-` cookie, breached
    passwords refused, the same answers whether an address has an account or not;
  - emails in English and French, sent through SMTP, read in Mailpit on a development machine;
  - global guards: every route needs a session unless it is `@Public()`, every write comes from the web
    application, and the workspace in the path must be one of the user;
  - `POST /api/v1/workspaces`: one workspace per owner, with two default categories, in one transaction.
- Web (0036): TanStack Router, forms checked by the contracts, and the whole way from the sign-up to
  the workspace. A 401, from any call, empties the cache and opens the sign-in page.
- Departures from the plan:
  - Confirming an address requires the password too: the link alone would confirm an account that
    someone else created with this address (0033).
  - No form action of React 19: it empties the fields after a refusal (0036).
  - `ledger` creates the default categories, and `workspace` only decides when (0035).
  - The web step took five commits instead of four.
- Deferred:
  - Lot 5: a design system, in its own ADR, before the first screens of the ledger; opening the page
    that the user had asked for once they have signed in, with paths of the application only.
  - Lot 11: purge of the accounts never confirmed and of expired sessions, `security_event`, protection
    of one account against many addresses.
  - Lot 12: email provider with SPF and DKIM, watching the emails that fail, `APP_ORIGIN`, measure of
    the 300 ms minimum on the server, `index.html` for every path that is not a file nor `/api`.
- To watch:
  - Integration tests failed at random during the lot. The cause was not their number, but
    `CREATE DATABASE` and `DROP DATABASE` running beside other tests: they hold a lock, or force a
    checkpoint, that delays every new connection when the disk stalls. Both now run outside of the tests.
  - npm audit: 4 high and 2 low findings. `mysql2` is new, installed by Prisma and Better Auth, while we
    only connect to PostgreSQL; `effect` and `minimatch` remain. The only fix offered is Prisma 8,
    which Better Auth 1.7 does not accept.
  - An upgrade of Better Auth, Prisma or `pg` goes alone in its commit: hashed tokens, outages and
    messages of the logs are recognised by details that only the integration tests check.
  - Invariant identifiers (`O2`, `R1`, `K1`…) are still to be defined before lot 5.

## Lot 5 outcome

- Versions: root and every workspace at 0.7.0.
- Dependencies: `@base-ui/react` 1.10.0, `lucide-react` 1.96.0 and the Geist font in the browser; `tailwindcss`
  4.3.5, `prettier-plugin-tailwindcss` 0.8.1 and `axe-core` 4.14.1 for the build and the tests. No migration.
- Rules: `docs/invariants.md` gives the meaning of every identifier, and a test refuses one that is not in it
  (0037).
- API, one ADR per decision (0038–0041):
  - `If-Match` on every change of an entity (428 without it, 412 when it is stale), and an `ETag` made from the
    `version` of the body, replayed answers included;
  - amounts and dates as strings, with one schema each in the contracts;
  - categories: created, renamed, archived and restored; their kind changes until a line uses it;
  - accounts: created with their opening, listed with their balance today, renamed, corrected, archived and restored.
- Web (0042–0044): the page asked for opens after the sign-in; accounts and categories, with amounts typed the way
  their user writes them; what was typed survives a conflict; two themes, light and dark, on the components of
  shadcn/ui; `axe-core` on every page.
- Departures from the plan:
  - Components of shadcn/ui, two themes, and our own lists and calendar: the elements of the browser, chosen first
    (0042), worked but could not take our look (0044).
  - The web step took nine commits instead of three.
  - A `PUT` that is already made answers 200, whatever its version: the plan compared the two states in the
    web application instead (0038).
  - A name taken by an archived item has its own error code, not a parameter (0040).
- Deferred:
  - Lot 6: `A4`, `A5` and `O6` checked when an operation is written, with `FOR SHARE` on its accounts and
    categories (without it, `K2` does not hold); the opening recomputed when older history is added (0004); a list
    with a search for the categories; dates that can be typed (0044).
  - Lot 10: what `A4` and `A5` allow for an adjustment.
  - Lot 11: `font-src 'self'` in the CSP of the web application (0044).
- To watch:
  - The pages were never opened on a real phone, only in a window of its size: `dev:web` listens on `localhost` only.
  - JavaScript weighs 242 kB, compressed, against 177 before shadcn/ui.
  - npm audit: the same 4 high and 2 low findings. `@nestjs/cli` 12.1.0 fixes the low ones: with the other minor
    updates, after the merge, in their own branch. The high ones come with Prisma 7, and wait for a Prisma release or
    for a Better Auth that accepts Prisma 8.
  - Integration tests failed several times on a busy machine, on timeouts, and passed when run alone.

## Lot 6 outcome

- Versions: root and every workspace at 0.8.0.
- Dependencies: `fast-check` 5.0.1 in the API too, for the property tests of the splits. No migration.
- API (0045, 0046):
  - transactions created and corrected with their lines, whose identifiers and archived categories they keep, and
    voided for good;
  - `A3`, `A4`, `A5`, `K3`, `M1`, `O2`, `O6` and `O7` checked in the domain, while the account and the categories are
    held with `FOR SHARE`;
  - the operations listed page by page, filtered, searched without case nor accents, with the balance of an account
    after each one.
- Web (0047, 0048): dates that are typed, a list with a search, the page of the operations, their entry one by one or
  in a series, the split, the corrections, the voiding, and the operations of an account on its page.
- Departures from the plan:
  - An operation older than the opening of its account is refused, instead of moving the opening: the balance that the
    user knew would be lost (0045).
  - The form of an operation asks before it loses what was typed, which 0044 had ruled out for the short ones (0048).
  - Asked for by the developer on the way: the offset of the time zones, a cross in the search, the "Note" badge, and
    a soft colour for the amounts.
  - A review of the whole branch before the end found what no commit showed alone: a tab open since the day before
    offered that day for a new operation.
- Deferred:
  - Lot 7: which of the two dates of a transfer the list shows, and a filter by type (0046).
  - Lot 8: an expense that has a refund can no longer be voided, nor lose its line (0045).
  - Lot 10: history older than an opening, with a known balance to start from; what `A4` and `A5` allow for an
    adjustment.
  - Lot 12: the searched text kept out of the log of the proxy (0046).
  - Without a lot: the notes of the lines, on the screen and in the search.
- To watch:
  - Tried in Edge and in Firefox, never in Safari nor on a real phone. There, look at the keyboard of the amount of an
    operation: it has letters, for a minus sign that "Expense" and "Income" now replace.
  - Whoever leaves a form while it is being sent reads that nothing is saved, although it may be. The list then shows
    it.
  - After many "Show more", a write reads all these pages again (0048).
  - JavaScript weighs 265 kB, compressed, against 242.
  - npm audit: 4 high findings, which come with Prisma 7 as before, and 2 moderate ones, which come with
    `@nestjs/cli`. The minor updates go in their own branch, after the merge.
