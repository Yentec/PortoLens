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
- **`SameSite=Lax` does not stop every request of another site.** Another subdomain, or another port of
  the same host, is the same site for a browser, which then sends the cookie. And a request that needs
  no cookie, such as a sign-out without a body, reaches the API from any HTML form.
- A browser sets `Origin` itself on every write, and no page can change it. It may leave it out of a
  read. The proxy of Vite passes it on unchanged.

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

### Origin

- **Every request but `GET`, `HEAD` and `OPTIONS` must have an `Origin` equal to `APP_ORIGIN`** (0031).
  Otherwise: **403 `ORIGIN_NOT_ALLOWED`**. A method that nobody thought of is checked, never let
  through.
- A missing `Origin` is refused too: the web application is the only client.
- `checkOrigin` is a middleware, before the body parser: the body of a refused request is not read, and
  no guard, session nor database is involved. No route can opt out of it.
- It compares the whole text: a subdomain, another port or `null` are other origins.
- The origin received is neither logged nor sent back: it is anything a client typed.
- The API sends no CORS header: another site can read none of its answers.

## Alternatives considered

- **A guard on each controller**: a forgotten one opens a route, and nothing shows it.
- **A middleware for the session**: it does not know which route will answer, so neither whether it is
  public.
- **Reading the user from the request object**: untyped, and out of reach of the use cases.
- **A session cached in the cookie**: saves the query, but a revoked session would go on working.
- **A guard for the origin**: it runs once the body is read, and only on routes that exist.
- **An anti-CSRF token**: one more secret to hand to the web application, to keep and to renew, for the
  same protection.
- **`Sec-Fetch-Site`**: tells `same-origin` from `cross-site` without any configuration, but older
  browsers do not send it.
- **Accepting a write without `Origin`**, for scripts: a hole to remember, for clients that do not
  exist.

## Consequences

- Every request with a session costs one more query.
- A 401 has no `WWW-Authenticate` header, although HTTP asks for one: no standard scheme describes a
  session cookie, and a known one would make browsers open their own dialog.
- An unknown route answers 404 without a session: it tells which routes exist, which is no secret.
- A script, or a tool such as `curl`, must send `Origin` to write: it is easy to forge outside of a
  browser. The check protects the user of a browser, and identifies nobody.
- A wrong `APP_ORIGIN` refuses every write, sign-in included: check it with each deployment (lot 12).
- The rate limit (0026) comes later and does not count the refused writes, like the bodies that cannot
  be read: refusing them costs almost nothing.
- A webhook or a public API would need its own way in, by a new ADR.
- Sensitive actions will need a recent sign-in (0013): the guard does not check it yet.
