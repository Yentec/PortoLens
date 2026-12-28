# 0021. Unit of work

- Status: Accepted, authentication tables amended by [0032](0032-authentication-module.md), requests
  without a workspace by [0034](0034-request-guards.md) and [0035](0035-workspace-creation.md)
- Date: 2026-12-16

## Context

0009 requires every request to run in a transaction that sets `app.workspace_id` and `app.user_id`
with `set_config(..., true)`, and repositories to read the workspace from the request context. 0011
puts the unit of work in the `platform` module, and 0003 asks for it to be written with
`AsyncLocalStorage`. None of them says who opens it, how a repository of another module
reaches its transaction, or what happens when something fails.

Checked with Prisma 7.10 and PostgreSQL 18, through interactive transactions (`$transaction`):

- when the callback catches the error of a failed statement and returns, Prisma sends `COMMIT`,
  PostgreSQL answers `ROLLBACK` without an error, and the caller is told that everything was saved;
- a deferred constraint trigger that fails at `COMMIT` rejects with a bare `DriverAdapterError`,
  whose SQLSTATE is in `cause.originalCode` (not in `meta`, as for a failed query);
- an error thrown by the callback is rethrown as the very same object;
- the transaction-local settings are gone when the connection returns to the pool;
- a deadlock rejects with `P2010` and SQLSTATE `40P01`.

NestJS 12 runs a controller in the asynchronous context in which an interceptor calls
`next.handle()`.

dependency-cruiser lets other modules import only the `application` layer of `platform`.

## Decision

### One transaction per request

- `UnitOfWorkInterceptor` (global, `configureApp`) runs every request that has a tenant in one unit
  of work, read-only for `GET` and `HEAD`. It covers validation, the use case and the mapping of the
  response, which is sent once the transaction is committed: a `COMMIT` that fails answers 500,
  never a success that was not saved.
- **Use cases never open a unit of work**: their repositories use the one of the request. The record
  of an idempotency key holds the HTTP response and must be committed with the writes, so the
  transaction has to outlive the use case.
- The write path of 0011 keeps its steps, but the transaction now opens first, before validation.
- A request without a tenant opens no transaction. Background jobs open their own (lot 11).

### Two injection tokens

- **`UnitOfWork`** (`platform/application`), for the interceptor and background jobs:
  `run(work, { readOnly? })` runs `work` in one transaction, commits when it resolves, rolls back
  and rethrows its error otherwise.
- **`CurrentTransaction`** (`platform/application`), for repositories: `client` is the Prisma client
  of the transaction being run. Outside of a unit of work it throws: a query there would run without
  the Row-Level Security settings and seem to find nothing.
- Both are abstract classes, like `IdGenerator`, implemented by one class of the infrastructure
  (`PrismaUnitOfWork`) and exported by `PlatformModule`. This adds them to the ports that 0011
  lists (repositories, `Clock`, `IdGenerator`). `PrismaService` stays internal.

### Tenant

- The tenant (`workspaceId`, `userId`) is part of `RequestContext`, set by the membership guard
  (lot 4) and never by the caller of `run`. A request without a tenant cannot open a unit of work.
- Operations without a workspace (creating one, listing one's memberships) and background jobs are
  decided with them (lots 4 and 11).

### Transaction

- `READ COMMITTED`, stated explicitly so that a server setting cannot change it. Rules across
  aggregates take the row locks of 0011.
- Waits at most 2 s for a connection (like the pool) and lasts at most 5 s from `BEGIN` to `COMMIT`.
- Both settings are set in one statement, transaction-local. `readOnly` adds
  `SET TRANSACTION READ ONLY` first: reads go through a unit of work as well.
- A unit of work cannot start inside another (it throws), so a use case that opened its own would
  fail at its first test.

### Failures

- Before returning, `run` sends one more statement: if the transaction was already aborted
  (`25P02`), it throws `TransactionAbortedError` instead of a silent `ROLLBACK`.
- A failure before `work` starts (no connection, pool busy, `BEGIN` refused) becomes
  `DatabaseUnavailableError` (503 `SERVICE_UNAVAILABLE`, logged as a warning): nothing ran, the
  request may be sent again.
- Anything else is rethrown unchanged: a `DomainError` answers 422; a failure at `COMMIT`, a
  timeout or a deadlock is a bug (500, logged by its codes, 0019). `describeError` reads the
  SQLSTATE of a bare `DriverAdapterError` too.
- No automatic retry on deadlock: it would run `work` again, which must then have no effect outside
  the database. With one member per workspace and locks taken in a fixed order, a deadlock reveals
  a bug. To reconsider with households or background jobs.

## Alternatives considered

- **Use cases that open their unit of work**: the transaction would be committed before the
  controller has built the response, so an idempotency key could not be saved with the writes.
- **Each controller opening it**: the same boundary, repeated in every route and easy to forget.
- **The tenant as an argument of `run`**: explicit, but the caller could pass another workspace
  than the one the guard checked; 0009 reads it from the request context.
- **One token for use cases and repositories**: use cases would see the Prisma client.
- **Reusing the outer transaction for a nested call**: transactions would begin and end where
  nobody sees it.
- **A Prisma extension that records failed queries**, instead of one more statement: more code, and
  it misses an error caught by code that does not go through the extension.
- **`nestjs-cls` and its transactional plugin**: rejected by 0003.

## Consequences

- No query runs without the settings of Row-Level Security, and no write is reported as saved when
  it was rolled back.
- Every unit of work costs one more round trip to the database.
- A request with a tenant holds one connection of the pool while it runs: no slow work (an outgoing
  HTTP call) belongs in a use case.
- Use cases and repositories can be written from lot 4 on; their integration tests open a request
  context with a tenant, then call them inside `run`.
