---
paths:
  - 'apps/api/**'
---

# API rules (ADR 0011, 0012, 0013)

- Write path: Zod validation (shape only) → controller maps to a command → idempotency check →
  unit of work (one SQL transaction that also sets the RLS settings) → load aggregates with the
  required row locks → domain rules → save → audit event → commit.
- Database access (`platform/infrastructure/prisma.service.ts`): `PrismaService` is internal to the
  platform module and never exported; other modules go through the unit of work. The API starts
  without a database; `GET /api/health/ready` answers 503 until it responds.
- Use cases depend on ports (repositories, `Clock`, `IdGenerator`), never on Prisma directly.
- Analytical reads (dashboard, balances) are SQL in the `reporting` module via `$queryRaw`
  tagged templates with a Zod schema per row. `$queryRawUnsafe` / `$executeRawUnsafe` are forbidden.
- HTTP: REST under `/api/v1/workspaces/:workspaceId/…`; `ETag` + `If-Match` (428 / 412);
  `Idempotency-Key` on every `POST`; errors as `application/problem+json` with a `code`; a resource
  of another workspace answers 404.
- Errors (ADR 0019): business rules throw a `DomainError` subclass (422); anything the filter does
  not recognise, bare `HttpException`s included, is a bug (500, logged). A new code joins
  `ERROR_CODES`, with its en + fr translations, in the same commit as the code that raises it; a
  library that throws an `HttpException` gets its entry in `platform/http/problem.ts`. Never log an
  error, its message nor its `stack`: libraries copy the rejected value into them. Use
  `describeError` (`platform/application`), which keeps the class, the codes and the stack frames.
- Global HTTP settings live in `src/app.setup.ts` (`configureApp` and `APP_OPTIONS`), shared by
  `main.ts` and tests (`startTestApp()`, with the probe routes of `test/support/probe.module.ts`;
  pass `testConfig({ DATABASE_URL: database.runtimeUrl })` in integration tests).
  Only JSON bodies are read, up to 100 kB.
- Configuration comes from environment variables validated at startup; document each new variable
  in `.env.example`. Only `src/main.ts` reads `process.env` (ESLint): it calls `loadConfig`
  (`src/config/app-config.ts`) before NestJS starts and passes the result to
  `AppModule.register(config)`; providers inject `AppConfig`, tests use `testConfig()`.
  Errors name the variables, never their values (a URL holds a password).
