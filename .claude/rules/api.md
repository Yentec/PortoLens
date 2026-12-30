---
paths:
  - 'apps/api/**'
---

# API rules (ADR 0011, 0012, 0013)

- Write path: unit of work (one SQL transaction per request, which also sets the RLS settings) →
  idempotency check (`POST`) → Zod validation (shape only) → controller maps to a command → load
  aggregates with the required row locks → domain rules → save → audit event → store the response
  under its key → commit → response.
- Database access (`platform/infrastructure/prisma.service.ts`): `PrismaService` is internal to the
  platform module and never exported; other modules go through the unit of work. The API starts
  without a database; `GET /api/health/ready` answers 503 until it responds.
- Unit of work (ADR 0021): `UnitOfWorkInterceptor` runs every request that has a tenant in one
  transaction, read-only for `GET`. Use cases never call `UnitOfWork.run` (a nested one throws);
  repositories query `CurrentTransaction.client` (`platform/application`). The tenant comes from
  `RequestContext`, never from the caller. Never catch the error of a failed statement to carry on:
  the transaction is aborted and the request fails anyway. No slow work (outgoing HTTP) in a use
  case: it holds a connection.
- Audit (ADR 0024): a use case that changes data calls
  `AuditLog.record({ action, entityId, before, after })` after saving, with whole snapshots; the
  action reads `operation.voided`. Nothing detects a missing event: each use case tests its own.
  Read the history by `id`, not by `occurred_at`.
- Use cases depend on ports (repositories, `AuditLog`, `Clock`, `IdGenerator`), never on Prisma
  directly. "Today" for a workspace is `clock.today(workspace.timezone)`, never `new Date()` nor
  the UTC day (ADR 0005); tests fix the time with `FixedClock` (`test/support`).
- Analytical reads (dashboard, balances) are SQL in the `reporting` module via `$queryRaw`
  tagged templates with a Zod schema per row. `$queryRawUnsafe` / `$executeRawUnsafe` are forbidden.
- HTTP: REST under `/api/v1/workspaces/:workspaceId/…`; `ETag` + `If-Match` (428 / 412);
  `Idempotency-Key` on every `POST`; errors as `application/problem+json` with a `code`; a resource
  of another workspace answers 404.
- Idempotency (ADR 0023): `IdempotencyInterceptor` handles every `POST` that has a tenant; routes
  declare nothing. Tests send `Idempotency-Key: "<uuid>"`, quotes included. Every response
  whose transaction commits is stored, whatever its status: report a failure by throwing. It is
  stored as JSON: a `POST` handler returns plain data, never a stream.
- Versions (ADR 0038): in a workspace, a `PUT`, `PATCH` or `DELETE` route, and a `POST` whose path names an
  entity (`/accounts/:accountId/archive`), has an `@IfMatch() version: number` parameter
  (`platform/http/if-match.ts`): without one, it answers 500. The use case loads the entity with
  `FOR UPDATE`, returns it as it is when what is asked for is already in place (no new version, no
  audit event), then calls `expectVersion(entity, version)` (`platform/application`) before changing
  it. Each one tests a stale version (412) and a change already made (200). The answer has the
  `version`: `VersionInterceptor` makes the `ETag` from it, except for a `PUT`.
- Validation (ADR 0022): every `@Body()`, `@Query()` and `@Param()` parameter is typed with a class
  `extends createZodDto(schema)` (`platform/http/zod-dto.ts`), taken whole: without one, the global
  `ZodValidationPipe` answers 500. Request schemas use `z.strictObject` at every level, and
  `z.coerce` for query values, which are strings. An invalid input answers 400 `VALIDATION_FAILED`
  with `errors: [{ path, code }]`. The pipe also refuses text that PostgreSQL cannot store (NUL,
  lone surrogates) in every value and key, whatever the schema (ADR 0028). An invalid path
  parameter answers 404 `NOT_FOUND`, like an unknown resource: identifiers use `idSchema`
  (`@portolens/contracts`), and a guard that reads one before the pipe checks it with it. An
  unknown resource, or one of another workspace, throws `NotFoundError` (`platform/application`).
  The HTTP layer of a module may import `platform/http` only.
- Amounts and dates (ADR 0039): requests use `amountSchema` and `calendarDateSchema`, answers `moneySchema`
  and `calendarDateSchema` (`@portolens/contracts`). They stay strings: the controller calls `Money.of` and
  `CalendarDate.parse`. The amount of an entry or a line is a `nonZeroAmountSchema` (`M1`). A date in the
  future is a business rule (`expectNotInFuture`, 422), not a matter of shape: "today" is
  `WorkspaceCalendar.today()` in the ledger.
- Locks (ADR 0045): an operation takes itself with `FOR UPDATE` when it changes, then its accounts, then its
  categories, both in the order of their identifiers and with `hold` (`FOR SHARE`), before it checks a rule. The use
  case that changes an account or a category takes it with `load` (`FOR UPDATE`). Never change what was only held:
  two requests would block each other (deadlock, 500).
- Names and lists (ADR 0040): a name is a `nameSchema`. Its use case looks for the name before it writes, to tell
  an archived holder (409, two codes), and the repository turns the violation of the index
  (`violatedIndexOf`) into the same error, for simultaneous requests. A list answers `{ items }`.
- Operation list (ADR 0046): `{ items, nextCursor }`. A new filter goes outside of the `movement` part of its query,
  or it would change the balances. Every query that sorts or adds up entries follows its order
  (`date`, the opening first, then the identifier of the operation), and a condition on this order needs a second
  one on the date alone, or PostgreSQL does not use the index.
- Errors (ADR 0019): business rules throw a `DomainError` subclass (422), or a `ConflictError` one
  (409, ADR 0035) for a unique constraint that users can run into; anything the filter does
  not recognise, bare `HttpException`s included, is a bug (500, logged). A new code joins
  `ERROR_CODES`, with its en + fr translations, in the same commit as the code that raises it; a
  library that throws an `HttpException` gets its entry in `platform/http/problem.ts`. Never log an
  error, its message nor its `stack`: libraries copy the rejected value into them. Use
  `describeError` (`platform/application`), which keeps the class, the codes and the stack frames.
- Global HTTP settings live in `src/app.setup.ts` (`configureApp` and `APP_OPTIONS`), shared by
  `main.ts` and tests (`startTestApp()`, with the probe routes of `test/support/probe.module.ts`;
  pass `testConfig({ DATABASE_URL: database.runtimeUrl })` in integration tests).
  Only JSON bodies are read, up to 100 kB.
- Security headers (ADR 0025): `setSecurityHeaders` covers every response, `Cache-Control: no-store`
  included. Express sends no automatic `ETag`: the only one is the version of an entity (ADR 0038).
- Rate limit (ADR 0026, 0033): one counter per IP address for all routes, `RATE_LIMIT_PER_MINUTE`;
  429 `RATE_LIMITED` with `Retry-After`. A route is excluded with `@SkipThrottle()`, for probes only.
  A route that tries a password or an emailed link has `@LimitAuthentication()` too
  (`AUTH_RATE_LIMIT_PER_MINUTE`).
- Request context and logs (ADR 0020): `RequestContext` (`platform/application`) holds the request
  identifier, generated by the API and returned in `X-Request-Id`. `RequestLogger` adds it to every
  log line: never add it by hand. Callbacks of shared resources (pool events) log through
  `requestContext.outside(…)`. The access log writes route templates, never the received path.
- Emails (ADR 0031): `Mailer.send(email)` (`platform/application`) returns at once and never
  throws. Never make a response wait for an email: its duration would tell which addresses have an
  account. A failure is logged by `SmtpMailer` with the `kind` of the email only, never its address,
  subject nor link. `startTestApp` records the emails: `app.get(Mailer)` is a `RecordingMailer`.
  An address receives 5 emails an hour (`EmailQuota`): tests use a new address each time.
  Texts live in the module that sends them (`identity/application/account-emails.ts`), with an entry
  per `Language` (`@portolens/contracts`), and never hold data typed by a user.
- Better Auth (ADR 0029, 0032): routes call `BetterAuth.api.*`, inside `inLanguage(language, …)` when
  the call sends an email. Never mount its handler, nor return its answers or errors as they are.
  `AuthDatabase` (authentication tables, outside of the unit of work) is for `identity` only.
  Upgrade `better-auth` alone, in its own commit, and run the integration tests.
- Guards (ADR 0034): every route requires a session (`AuthGuard`, 401 `UNAUTHENTICATED`) unless it is
  `@Public()` (`platform/http/public.ts`), which `test/guards.api.spec.ts` lists. The user is
  `RequestContext.userId`, never taken from the request.
- Workspace of a request (ADR 0034): the path of its routes is `v1/workspaces/:workspaceId/…`, with that
  exact parameter name: `WorkspaceMemberGuard` then checks the membership (404 `NOT_FOUND`) and sets
  the tenant. Their path DTO declares `workspaceId: idSchema` too (it is strict), but nothing reads it.
  A use case that acts in no workspace reads through `UnitOfWork.readAsUser`, never `run`: only
  `CreateWorkspace` sets its own workspace and calls `run` (ADR 0035). Integration
  tests get a real user with `signInNewUser(app, database)`.
- `ledger` never imports `workspace` (dependency-cruiser): it reads the settings of its workspace, such
  as the time zone, in the database. `workspace` calls `ledger` to create the default categories, in
  the same unit of work (ADR 0035).
- Origin (ADR 0034): `checkOrigin` answers 403 `ORIGIN_NOT_ALLOWED` to every write whose `Origin` is
  not `APP_ORIGIN`, before the body is read. Tests send their writes with `fromWebApp(app)`
  (`test/support`), called for each request. Never enable CORS.
- Authentication routes (ADR 0033): controllers call the port `Authentication`; only
  `BetterAuthAuthentication` calls Better Auth, translates its errors, and turns an outage
  (`AuthDatabase.isOutage`) into `DatabaseUnavailableError`. A refused password or link answers 422:
  401 is only for a missing session. Confirm an address through
  `BetterAuth.verifyEmail(token, password)` only: a link alone would confirm the account of someone else. Never
  answer sooner, nor differently, when an address is unknown.
- Passwords (ADR 0029, 0032): `hashPassword` / `verifyPassword` (`identity/infrastructure`) normalise
  the password themselves. A route that sets a password asks `BreachedPasswords` first, outside any
  transaction. Tests use `FakeBreachedPasswords` (`test/support`): never call the real service.
- Configuration comes from environment variables validated at startup; document each new variable
  in `.env.example`. Only `src/main.ts` reads `process.env` (ESLint): it calls `loadConfig`
  (`src/config/app-config.ts`) before NestJS starts and passes the result to
  `AppModule.register(config)`; providers inject `AppConfig`, tests use `testConfig()`.
  Errors name the variables, never their values (a URL holds a password).

## Pitfalls

- An interceptor that opens an `AsyncLocalStorage` context calls `next.handle()` inside it: NestJS
  runs the controller in the context where `next.handle()` was called (`UnitOfWorkInterceptor`).
- `express` is not a dependency of the API (it comes with `@nestjs/platform-express`): type
  requests with `IncomingMessage` from `node:http`, or dependency-cruiser refuses the import.
- A test that moves the time while an HTTP server runs fakes `Date` only
  (`vi.useFakeTimers({ toFake: ['Date'] })`): fake timers would stop the server.
- supertest has no `localAddress`: send from another address with
  `.agent(new Agent({ localAddress: '127.0.0.2' }))` (`node:http`).
- `testConfig()` raises the rate limits out of reach: a test of a limit sets
  `RATE_LIMIT_PER_MINUTE` or `AUTH_RATE_LIMIT_PER_MINUTE` itself.
- `@nestjs/throttler`: `setHeaders: false` also removes `Retry-After`, and its default key is one
  counter per route. A named limit adds its name to every header, `Retry-After` included
  (`RateLimitGuard`), and needs a key of its own.
- Better Auth swallows some failures and answers a success (`signOut`, emails): check the result.
- Requests sent together do not overlap for sure: a test of a row lock passed without the lock. Hold the
  row from the test until every request waits for it: `waitForLocks` (`test/integration/support`). To hold a request
  of the API instead, once it has written, make its `AuditLog.record` wait (`transactions.int.spec.ts`).
