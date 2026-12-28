# 0029. Better Auth integration

- Status: Accepted, email index amended by [0030](0030-authentication-tables.md)
- Date: 2026-12-26

## Context

0013 chooses Better Auth with a small in-house NestJS layer, and says how: mount its handler on
`/api/auth/*`, and have an `AuthGuard` call `getSession`. It also requires slow password hashing
with OWASP parameters, session tokens stored hashed, a `__Host-` cookie, 7 days sliding and 30 days
absolute, identical answers whether an email exists or not, and auth-specific rate limits. 0003
keeps the NestJS glue in-house.

Checked with Better Auth 1.7.32 (the latest stable release; 1.8 is in beta), on its memory adapter,
then on its Prisma adapter with a Prisma 7.10.1 client generated like the API's, on PostgreSQL 18,
and with Chrome 158, Edge 159 and Firefox 162:

- **Answers.** Its routes answer `{ message, code }`, not Problem Details. An error of Prisma
  reaches the caller unchanged (a `PrismaClientValidationError` whose message holds the email), and
  its logger receives the message of database errors. When two sign-ups of one new email race, one
  succeeds and the others answer 422 `FAILED_TO_CREATE_USER`, which tells that the email exists.
- **Server-side calls.** Every route can be called as a function,
  `auth.api.signUpEmail({ body, headers, returnHeaders: true })`, which returns the result and the
  `Set-Cookie` headers to send.
- **Existing email.** With `requireEmailVerification`, signing up with an existing email answers
  like a new sign-up and hashes the password anyway: 85 to 91 ms against 88 to 103 ms for a new
  email, on the database. A password reset for an unknown email answers like for a known one.
- **Password hashing.** scrypt with N = 16384, r = 16, p = 1, below the OWASP minimum. A hash and a
  verify function can be supplied. Node.js 26 has `crypto.argon2`: argon2id with the OWASP
  parameters (19 MiB, 2 passes, 1 lane) takes 35 ms here, without any warning.
- **Session token.** 32 random characters (about 190 bits), stored as is in `session.token` and
  looked up as is, also in 1.8. The cookie holds the token **signed** with the secret (HMAC): a token
  without its signature, or with a forged one, gives no session.
- **Adapter.** A wrapper around the Prisma adapter that hashes `token` in the data and the where
  clauses of the session model, and hands Better Auth back the raw token it already knows, passes
  sign-in, session reads, sliding renewal, sign-out and the revocation of every session on password
  reset. Listing sessions returns the hashed values.
- **Cookie.** It prefixes its cookie names with `__Secure-` when `useSecureCookies` is on, never with
  `__Host-`; a configured name is kept as is when it is off. The three browsers keep a cookie
  `__Host-portolens.session; Path=/; HttpOnly; Secure; SameSite=Lax` set by `http://localhost` or
  `http://127.0.0.1`, and refuse a `__Host-` cookie without `Secure`.
- **Lifetimes.** `expiresIn` and `updateAge` give a sliding expiry that keeps `createdAt`. There is no
  absolute lifetime: a session created 31 days ago is still accepted. `freshAge` (recent
  authentication) compares `createdAt`, so a renewal does not make a session fresh again.
- **IP address.** Read from `X-Forwarded-For` by default, which any client can send, for its rate
  limit and the `session.ip_address` column. `ipAddressHeaders` chooses the headers.
- **Rate limit.** Its own, in memory, enabled in production only.
- **Telemetry.** A package is installed, disabled unless enabled.
- **Schema check.** The Prisma adapter refuses to run when the schema lacks a column of its own
  model (`user.image`, the OAuth columns of the account table), unless the check is turned off. Its
  email verification then updates the user `where: { email }`, which Prisma only accepts on a field
  declared `@unique`.
- **Prisma.** Better Auth accepts Prisma 5 to 7. Prisma 8.0.1 is out since 2026-12-22.

## Decision

### Our routes, not its handler

- The API exposes its own routes under `/api/v1/auth/…` (sign-up, email verification, sign-in,
  sign-out, forgotten and new password), which call `auth.api.*` on the server. **The handler of
  Better Auth is never mounted**: its routes are unreachable.
- Our routes keep everything that applies to other routes: Zod contracts and the validation pipe
  (0022, 0028), Problem Details with our own codes (0019), the throttler (0026), the request log
  (0020) and `apiFetch` on the web side (0027).
- They pass Better Auth only the headers it needs (cookie, `User-Agent`, client address), and copy
  its `Set-Cookie` headers into the response. Its answers and errors never reach the client as
  they are: each route maps them to its own contract.
- Links in emails point to pages of the web application, built from the token that Better Auth
  hands to the sending function; the page calls our route.

### Password hashing

- **argon2id** through `crypto.argon2` of Node.js, with the OWASP parameters: 19 MiB of memory,
  2 passes, 1 lane, a 16-byte random salt and a 32-byte tag. The hash is stored as a PHC string
  (`$argon2id$v=19$m=19456,t=2,p=1$<salt>$<tag>`), so that stronger parameters can come later;
  verification compares in constant time. A test pins the parameters.
- 12 to 128 characters (`minPasswordLength`, `maxPasswordLength`); breached passwords are decided
  with the sign-up routes.

### Session token stored hashed

- The adapter given to Better Auth wraps its Prisma adapter: the session token is stored and looked
  up as its SHA-256, and Better Auth keeps handling the raw token. The wrapper also wraps the
  adapters of transactions.
- The token is random and long, so a fast hash without salt is enough: nothing can be guessed from
  it.
- An integration test covers each path that touches a session: creation, read, renewal, sign-out,
  revocation of every session. Listing and revoking sessions (lot 11) go by session id.

### Cookie

- `__Host-portolens.session`, `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`, a `Max-Age` of 7 days
  renewed with the session: `useSecureCookies` off, `Secure` set by the default cookie attributes,
  every cookie name given in full under the same prefix (`__Host-portolens.dont_remember`).
- No session cache in a cookie (`cookieCache`): revoking a session takes effect at the next request.

### Lifetimes

- 7 days sliding, renewed at most once a day (`expiresIn`, `updateAge`).
- **30 days absolute, enforced by the `AuthGuard`** from `createdAt`, which never changes.
- A recent authentication lasts 10 minutes (`freshAge`).

### IP address and rate limit

- Better Auth reads the client address from one header, `x-portolens-client-ip`, which only our
  routes set, from the address of the connection as Express sees it (right once `trust proxy` is
  configured, lot 12). It never sees `X-Forwarded-For`.
- Its rate limit is off: our throttler carries the limits of authentication (0026).

### Other settings

- Telemetry off, explicitly. Identifiers are UUIDv7 from our `IdGenerator`
  (`advanced.database.generateId`).
- The schema check of the Prisma adapter stays on: the auth tables follow the model of Better Auth,
  unused columns included, and `user.email` is declared `@unique` besides the case-insensitive
  index on `lower(email)`.
- `better-auth` is pinned exactly; Prisma stays on version 7 until Better Auth accepts 8.

## Alternatives considered

- **Mounting the handler on `/api/auth/*`**, as 0013 planned: little code, but a second error format,
  a second validation, raw database errors in its answers, a client of its own on the web side, and
  the client chooses the address it reads.
- **The community NestJS package**: a single maintainer (0003).
- **scrypt**: its default parameters are below the OWASP minimum, and compliant ones (N = 2^17,
  r = 8) take about 330 ms per sign-in.
- **Storing the token in clear, relying on the signed cookie**: a leak of the database alone gives no
  session, but a leak of the database and the secret together gives all of them; 0013 asks for a
  hash.
- **A hook before the session is created**: the hashed value would come back to Better Auth, which
  would put it in the cookie.
- **Turning the schema check off to drop unused columns**: the next code path of Better Auth that
  reads one would fail at runtime instead of at startup.
- **`disableIpTracking`**: the address of a session helps the user recognise it (lot 11).
- **The rate limit of Better Auth**: in memory, per route, and in addition to ours.

## Consequences

- The auth routes are ours to write and test, about six of them, with the copy of `Set-Cookie`.
- The wrapper depends on the interface of database adapters: an upgrade of Better Auth must pass its
  integration tests before it is merged.
- The logger given to Better Auth receives the messages of database errors: it must describe errors
  with `describeError` and never log a message as it is (0019).
- The verification token is a signed JWT that holds the email in readable form, valid one hour and
  reusable until then: the link of the email carries it.
- A Dependabot update of Prisma to 8 is refused until Better Auth accepts it.
- 0013 stays valid, except for how Better Auth is mounted.
