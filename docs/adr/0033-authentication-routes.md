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
- **An account belongs to whoever created it, not to the owner of the address.** Someone signs up with
  the address of a victim. When the victim signs up later, their password is ignored; the link that
  they receive confirms the account of the attacker, who then signs in.
- Signing up with an address that has an account sends nothing, so its owner does not know why no
  email comes. Better Auth calls `onExistingUserSignUp` in that case. Its own function to send a link
  again takes 500 ms at least.
- Among five simultaneous sign-ups with one new address, one succeeds and four fail with
  `FAILED_TO_CREATE_USER`.
- After a new password, **the older links to choose one still work** until they expire, and an address
  that was never confirmed stays so: the user still cannot sign in. The link, the password and the
  sessions change in one transaction: when the sessions cannot be deleted, nothing changes.
- Asking for a new password takes 5.2 ms for a known address and 3.6 ms for an unknown one.
- A second limit of the throttler puts its name into its headers: `Retry-After-authentication`, which
  no client reads.

## Decision

### Routes

- All are `POST` under `/api/v1/auth/`, with a strict JSON contract in `packages/contracts`.

| Route             | Body                        | Success                                   |
| ----------------- | --------------------------- | ----------------------------------------- |
| `sign-up`         | email, password, `language` | 202, always the same                      |
| `verify-email`    | token, password             | 204 and the session cookie                |
| `sign-in`         | email, password, `language` | 204 and the session cookie                |
| `forgot-password` | email, `language`           | 202, always the same                      |
| `reset-password`  | token, password, `language` | 204, no session                           |
| `sign-out`        | none                        | 204, cookie removed, even without session |

- **No `Idempotency-Key`.** The keys belong to a workspace (0023) and these routes act in none.
  Sending a request again is harmless: at worst it opens a second session or sends a second email.
- `language` is the language of the email that the request may send (0031).
- The controllers call a port, **`Authentication`** (`identity/application`). Its implementation is the
  only code that knows the answers of Better Auth: the HTTP layer sees our errors and the cookies to
  return.
- Better Auth receives headers built from scratch: the address of the connection, and the
  `User-Agent` cut to 512 characters. Sign-out receives the cookie only.

### Sign-up

- The answer never tells whether the address has an account. **Its owner learns it by email**:

| The address has       | Email sent                                                     |
| --------------------- | -------------------------------------------------------------- |
| no account            | the link to confirm the address                                |
| an account to confirm | a new link; the account keeps its first password               |
| a confirmed account   | "You already have an account", with a link to the sign-in page |

- The breach check (0032) comes first, before looking for the account.
- When the account cannot be created, the API tries once more: a simultaneous request may have just
  created it. A second failure is a real one.

### Confirming an address

- **The link is not enough: the password of the account is required too.** The password is checked
  after the token and before the address is confirmed, inside the verification of Better Auth
  (`beforeEmailVerification`): calling it without a password throws.
- The request opens a session at once: the user has just typed their password.
- The link may be used again during its hour, always with the password.

### Forgotten password

- An address without an account receives nothing, and the answer does not tell.
- **A new password chosen from the link also confirms the address**: the link was received there. This
  gives an address back to its owner when someone else had signed up with it, since the password of
  that person is replaced at the same time.
- **It cancels the other links** to choose a password: an older email cannot take the account over.
  Both follow the commit of the password, in a transaction of their own (`onPasswordReset`): Better
  Auth offers no place inside its own.
- Every session of the account is closed (0013) and **none is opened**: the user signs in. Once
  two-factor authentication exists, an email must not be enough to go around it.
- **An email tells the change**, without a token and outside of the quota below: it is the only sign
  that the owner gets when someone else has used the link.
- The breach check comes before the link is used: after a refusal, the same link still works.

### Errors

- `PASSWORD_BREACHED`: the password appears in a public breach.
- `VERIFICATION_TOKEN_INVALID`: the link was changed, has expired, or its account no longer exists.
  The answer does not say which.
- `RESET_TOKEN_INVALID`: the same for the link to choose a new password. It has its own code because
  the user must ask for another link, not sign in.
- `INVALID_CREDENTIALS`: unknown address or wrong password, never which one. Also a wrong password
  with a valid link.
- `EMAIL_NOT_VERIFIED`: the password is right and the address is not confirmed. **A new link is
  sent**.
- All answer **422**, like any refused rule (0019). **401 means one thing only: this request needs a
  session and has none**, so that the web application can send the user to the sign-in page
  whichever route answers it.
- A database that does not answer is a **503** (0019), as everywhere else. `AuthDatabase.isOutage`
  recognises it: Better Auth queries the database by itself, outside of the unit of work that does so
  for other modules (0021). An error of Better Auth that we do not know stays a bug: 500.
- After a sign-out, the API reads the session again. If it is still there, the answer is an error and
  the browser keeps its cookie: the user must not believe that they are signed out.

### Duration

- **A sign-up, a forgotten password and a refused sign-in take 300 ms at least**, whatever the reason.
  This hides the few milliseconds that depend on the account. A successful sign-in does not wait.

### Limits

- **10 requests a minute per address** for the routes that try a password or an emailed link, all
  together (`AUTH_RATE_LIMIT_PER_MINUTE`), on top of the limit of every route (0026). A route joins
  them with `@LimitAuthentication()`. Sign-out does not.
- **5 emails an hour to one address** (`EmailQuota`), all kinds together but "your password has been
  changed": the requests may come from
  many IP addresses. Over it, the answer does not change, the email is not sent, and a warning
  without the address is logged. The count is in memory, like the rate limit (0026).
- **No lock-out of an account**: anyone could lock the account of someone else.
- `RateLimitGuard` replaces `ThrottlerGuard`, only to send `Retry-After` under its real name.

## Alternatives considered

- **The link alone confirms the address**, the usual way: it leaves the account to whoever created it.
- **A new sign-up replaces the password** of an account to confirm: the attacker can do the same just
  before the victim opens the link.
- **Asking for the password after the link**, in a sign-in: the address is already confirmed, and the
  attacker can sign in.
- **Telling that the address is taken**: simpler for the user, but it tells anyone who has an account.
- **A new link cancels the older ones as soon as it is asked for**: anyone could then cancel the link
  that the owner is about to open.
- **Opening a session after a new password**: one step less, to be undone with two-factor
  authentication.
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
- The outages without a code of their own are recognised by the exact text of the errors: an upgrade
  of `pg` or Prisma must pass `authentication.api.spec.ts`.
- If someone else has signed up with their address, the owner cannot confirm it with a password of
  their own: they go through the forgotten password.
- If the database stops right after a new password is saved, the answer is an error although the
  password has changed. Asking for another link repairs everything.
- Someone can use up the 5 emails of an address: its owner then waits up to an hour for a link.
  With several processes, or after a restart, more emails can go out.
- An account that is never confirmed stays in the database: purge with lot 11.
- The stored address of an IPv6 client is its /64 network, as Better Auth writes it.
- Until the `Origin` check of this lot, another site can make a browser sign out.
