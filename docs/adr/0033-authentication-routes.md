# 0033. Authentication routes

- Status: Accepted
- Date: 2026-12-28

## Context

0029 decides that the API exposes its own routes on top of Better Auth. It does not say what they
answer, which errors they return, nor how they are limited. Checked with Better Auth 1.7.32, Prisma
7.10.1 and `@nestjs/throttler` 6.8.0:

- A wrong password and an unknown address get the same error. An address that is not confirmed gets
  another one, but only with the right password.
- The password is hashed for an unknown address too: 33 ms, against 36 ms for a wrong password. The
  difference is small, and repeated requests can still measure it.
- **Its sign-out answers a success even when the session could not be deleted**: the failure is only
  logged.
- A database outage reaches the caller as an error of Prisma, or of the PostgreSQL driver without any
  code. When reading a session, Better Auth wraps it in an error 500 of its own.
- A second limit of the throttler puts its name into its headers: `Retry-After-authentication`, which
  no client reads.

## Decision

### Routes

- All are `POST` under `/api/v1/auth/`, with a strict JSON contract in `packages/contracts`.

| Route      | Body                        | Success                                   |
| ---------- | --------------------------- | ----------------------------------------- |
| `sign-in`  | email, password, `language` | 204 and the session cookie                |
| `sign-out` | none                        | 204, cookie removed, even without session |

- **No `Idempotency-Key`.** The keys belong to a workspace (0023) and these routes act in none.
  Sending a request again is harmless: at worst it opens a second session.
- `language` is the language of the email that the request may send (0031).
- The controllers call a port, **`Authentication`** (`identity/application`). Its implementation is the
  only code that knows the answers of Better Auth: the HTTP layer sees our errors and the cookies to
  return.
- Better Auth receives headers built from scratch: the address of the connection, and the
  `User-Agent` cut to 512 characters. Sign-out receives the cookie only.

### Errors

- `INVALID_CREDENTIALS`: unknown address or wrong password, never which one.
- `EMAIL_NOT_VERIFIED`: the password is right and the address is not confirmed. **A new link is
  sent**: nobody else can make us write to this address.
- Both answer **422**, like any refused rule (0019). **401 means one thing only: this request needs a
  session and has none**, so that the web application can send the user to the sign-in page
  whichever route answers it.
- A database that does not answer is a **503** (0019), as everywhere else. `AuthDatabase.isOutage`
  recognises it: Better Auth queries the database by itself, outside of the unit of work that does so
  for other modules (0021). An error of Better Auth that we do not know stays a bug: 500.
- After a sign-out, the API reads the session again. If it is still there, the answer is an error and
  the browser keeps its cookie: the user must not believe that they are signed out.

### Duration

- **A refused sign-in takes 300 ms at least**, whatever the reason. This hides the few milliseconds
  that separate an unknown address from a wrong password. A successful one does not wait.

### Limits

- **10 requests a minute per address** for the routes that try a password or an emailed link, all
  together (`AUTH_RATE_LIMIT_PER_MINUTE`), on top of the limit of every route (0026). A route joins
  them with `@LimitAuthentication()`. Sign-out does not.
- **No lock-out of an account**: anyone could lock the account of someone else.
- `RateLimitGuard` replaces `ThrottlerGuard`, only to send `Retry-After` under its real name.

## Alternatives considered

- **401 for wrong credentials**: common, but the web application would have to tell "wrong password"
  from "your session has ended" on each route.
- **403 for an address to confirm**: the same confusion with the refusals of the guards (0013).
- **Trusting the answer of the sign-out**: during an outage, the user would leave a shared computer
  with their session still open.
- **Deleting the session ourselves**: a second way to sign out, to keep in step with Better Auth.
- **Adding a random delay** instead of a minimum: an average over many requests removes it.
- **Counting the attempts per account**: the way to a lock-out. To reconsider with `security_event`
  (lot 11).

## Consequences

- A slow machine may take more than 300 ms to verify a password, and the difference shows again.
  Measure it with the deployment (lot 12).
- An attacker with many addresses gets around the limit per address: the length of the passwords, the
  breach check (0032) and the cost of argon2id remain.
- The outages without a code are recognised by the exact text of the driver errors: an upgrade
  of `pg` must pass `authentication.api.spec.ts`.
- The stored address of an IPv6 client is its /64 network, as Better Auth writes it.
- Until the `Origin` check of this lot, another site can make a browser sign out.
