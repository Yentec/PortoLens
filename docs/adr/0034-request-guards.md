# 0034. Request guards

- Status: Accepted
- Date: 2026-12-28

## Context

0013 gives the order of the guards and the lifetimes of a session. It does not say how a route is left
open, where the user of a request is kept, nor what an ended session answers. Checked with Better Auth
1.7.32, NestJS 12 and PostgreSQL 18:

- **Better Auth accepts a session of 31 days, and extends it.** An expired one is refused, its row
  deleted and its cookies cleared.
- A cookie without a valid signature gives no session, without any query.
- A guard returns before the controller runs: it cannot open an `AsyncLocalStorage` context around it,
  as the middleware of the request identifier does (0020).
- Reading a session takes 2.9 ms (median, local database).

## Decision

### Session

- **`AuthGuard` is global**, after the rate limit (0026). It requires a session on every route that is
  not `@Public()`: forgetting the decorator closes a route, never opens it.
- The public routes are the health probes and `/api/v1/auth/*` (0033). A test lists them: a new one
  fails until it is added on purpose.
- Without a valid session: **401 `UNAUTHENTICATED`**. A database that does not answer is a 503, so that
  the web application does not sign the user out during an outage.
- **30 days after the sign-in, the session ends**, however recently it was used: the guard closes it,
  clears the cookie and answers 401.
- The session is extended at most once a day (0029): the guard passes the new cookie on.
- The guard records the user in `RequestContext`, **once**: a second attempt throws.

## Alternatives considered

- **A guard on each controller**: a forgotten one opens a route, and nothing shows it.
- **A middleware for the session**: it does not know which route will answer, so neither whether it is
  public.
- **Reading the user from the request object**: untyped, and out of reach of the use cases.
- **A session cached in the cookie**: saves the query, but a revoked session would go on working.

## Consequences

- Every request with a session costs one more query.
- A 401 has no `WWW-Authenticate` header, although HTTP asks for one: no standard scheme describes a
  session cookie, and a known one would make browsers open their own dialog.
- An unknown route answers 404 without a session: it tells which routes exist, which is no secret.
- Sensitive actions will need a recent sign-in (0013): the guard does not check it yet.
