# Roadmap

Implementation order of the prototype (design phase: ADRs 0000–0016). Each lot ends with something
that works, is tested and passes CI. Sizes are relative (S < M < L).

| Lot | Content                                                                                                                                            | Size | Status                |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------- | ---- | --------------------- |
| 0   | Foundations: monorepo, TypeScript, Prettier, ESLint, ADRs, API and web skeletons, tests, PostgreSQL, dependency-cruiser, CI                        | M    | Done (packages 0.2.0) |
| 1   | `packages/primitives` (`Money`, `Currency`, `CalendarDate`, time zones), API `IdGenerator` (UUIDv7), `contracts` skeleton; unit and property tests | S    | Done (packages 0.3.0) |
| 2   | Data foundation: Prisma schema and migrations (from the draft), RLS, roles script, test databases per file, schema lint tests                      | M    | Next                  |
| 3   | Platform: request context, unit of work, Problem Details, `ZodValidationPipe`, idempotency, audit, helmet, throttler                               | M    | To do                 |
| 4   | Identity and workspace: Better Auth, sessions, guards, workspace creation with default categories                                                  | L    | To do                 |
| 5   | Accounts and categories                                                                                                                            | M    | To do                 |
| 6   | Transactions: splits, fixed charges, voiding, operation list                                                                                       | L    | To do                 |
| 7   | Transfers                                                                                                                                          | S    | To do                 |
| 8   | Refunds                                                                                                                                            | M    | To do                 |
| 9   | Dashboard (SQL read models, C14 property test, anonymised workbook fixture)                                                                        | L    | To do                 |
| 10  | Checkpoints and adjustments                                                                                                                        | S    | To do                 |
| 11  | Security and GDPR: TOTP, sessions management, security events, export and erasure, CSP                                                             | M    | To do                 |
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
  - 9 moderate npm audit findings in the ESLint toolchain (`minimatch`, dev only).
