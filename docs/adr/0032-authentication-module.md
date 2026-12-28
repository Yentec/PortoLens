# 0032. Authentication module

- Status: Accepted
- Date: 2026-12-28

## Context

0013 asks for passwords checked against known breaches and 0029 chooses argon2id and the settings of
Better Auth. They do not say what happens when the breach service does not answer, how two ways of
typing one password are treated, nor how Better Auth reaches the database: it works before the user
is known and opens its own transactions, while 0021 only gives other modules the transaction of a
workspace. Checked with Better Auth 1.7.32, Node.js 26 and the range API of Pwned Passwords:

- The default hash of Better Auth normalises the password (Unicode NFKC) first. A hash function
  that we supply receives the password as it was typed: "é" may be one character or two, depending on
  the system, and the password would be refused on another device.
- Pwned Passwords receives the first 5 digits of a SHA-1 and answers with about 2,000 hashes (80 kB)
  in 30 to 170 ms, without a key.
- At the `info` level, Better Auth logs the email of whoever signs up twice. Some other messages hold
  a received value.
- It reads environment variables by itself. `BETTER_AUTH_SECRETS` replaces the `secret` option, but
  not the `secrets` one. Cookies and verification tokens are signed with the current secret only,
  even when `secrets` lists several.
- An error thrown by a function that sends an email is logged, and the caller gets the usual answer.
- `better-auth/minimal` is the same without Kysely, its own database layer.

## Decision

### Database access

- **`AuthDatabase`** (`platform/application`), a port whose type only shows the four authentication
  tables and a transaction over them. It uses the client and the pool of `PrismaService`, which stays
  internal to `platform`.
- Only `identity` may import it (dependency-cruiser). Business tables stay behind the unit of work,
  and Row-Level Security would hide them here anyway.

### Better Auth

- One provider, `BetterAuth` (`identity/infrastructure`), built at startup, without the database.
- **`AUTH_SECRET`**, required, 32 characters at least, given through `secrets`. Changing it signs
  everyone out and breaks the verification links already sent.
- `hashSessionTokens` wraps the adapter (0029). It lists every operation: after an upgrade, a new one
  does not compile until it is handled.
- A call that sends an email runs inside `inLanguage(language, …)`: the functions that send emails do
  not receive the request. Without a language, the email is not sent and an error is logged.

### Logs

- Warnings and errors only. **The text of a message is logged only when it is in a list of fixed
  messages**; any other becomes "Unrecognised message, not logged". Errors go through
  `describeError`.

### Password hash

- As decided in 0029. **The password is normalised (NFKC)** before it is hashed, verified or looked up
  in breaches, by one function (`normalizePassword`).
- Verification reads the parameters in the stored hash: stronger ones can be used later while the
  existing passwords keep working.
- A stored hash that is not an argon2id PHC string is a bug: it throws, it is not a wrong password.

### Breached passwords

- `BreachedPasswords` (`identity/application`), implemented by `PwnedPasswords`. The routes that set a
  password (sign-up, new password) call it before Better Auth.
- A password seen **once** is refused.
- **When the service does not answer within 2 s, or answers something else, the password is
  accepted** and a warning is logged: an outage of a third party must not prevent signing up.
- The password never leaves the API, nor its whole hash. `Add-Padding` hides the size of the answer
  from whoever watches the network. The logs hold the reason of a failure, never the prefix.
- Tests never call the service: they use `FakeBreachedPasswords`, and `PwnedPasswords` is tested
  against a local HTTP server.

## Alternatives considered

- **Exporting `PrismaService`**: any module could go around the unit of work.
- **Better Auth inside the unit of work**: it needs a workspace, and a transaction cannot be opened in
  another.
- **Better Auth in the `platform` module**: `platform` would hold the rules of accounts and passwords.
- **The `haveibeenpwned` plugin of Better Auth**: its error, its time limit and its logs are not ours,
  and it only runs inside the routes of Better Auth.
- **Refusing the password when the service is down**: safer for one password, but nobody could sign up
  or choose a new password during the outage.
- **A copy of the list on our server**: no third party, but tens of gigabytes to store and update.
- **Refusing without normalising** any password outside ASCII: NIST SP 800-63B asks to accept them.

## Consequences

- An upgrade of Better Auth must pass `sessions.int.spec.ts`, which covers each path of a session. A
  message that it adds shows in the logs as unrecognised, until it is checked and listed.
- Setting `BETTER_AUTH_TELEMETRY` and `BETTER_AUTH_TELEMETRY_ENDPOINT` would turn its telemetry on in
  spite of our configuration: never set them.
- A breached password may be accepted during an outage: the warnings of the logs tell how often.
- Sign-up depends on an outgoing HTTPS request, up to 2 s longer when the service is slow. It must run
  outside any transaction (0021).
