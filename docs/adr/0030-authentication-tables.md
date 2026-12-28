# 0030. Authentication tables

- Status: Accepted
- Date: 2026-12-28

## Context

Better Auth needs four tables: the user, its sessions, its ways to sign in, and pending proofs (a
password reset). Its Prisma adapter refuses to run when one of its columns is missing (0029). The
`user` table exists since the first migration, with an email made unique by an index on
`lower(email)`.

0009 leaves these tables out of Row-Level Security and forbids the application to delete a user.
0029 stores session tokens hashed and passwords as argon2id. Checked with Better Auth 1.7.32, in
memory, then on these migrations with the rights of `app_runtime`:

- It stores and looks up emails in lower case. Its email verification updates the user by email,
  which Prisma only accepts on a field declared `@unique`.
- It requires a `name` at sign-up, and accepts an empty one.
- **It stores the token of a password reset in clear by default**, in `verification.identifier`
  (`reset-password:<token>`): reading the table would be enough to take over an account. With
  `verification.storeIdentifier: 'hashed'`, it stores a SHA-256 in base64url (43 characters) and
  the reset still works.
- Losing one setting (the adapter wrapper, the hash functions, `storeIdentifier`) raises no error by
  itself: the secret is stored in clear, or hashed too weakly.

## Decision

### Columns

- **`user.name` stays empty.** The sign-up form does not ask for a name: nothing shows one before
  households exist (0016).
- **No language column.** Requests carry the language of the interface, and emails follow it.
- The columns that Better Auth requires and Portolens does not use (`user.image`, the OAuth columns
  of `auth_account`) are nullable and never written.
- The table of the ways to sign in is `auth_account` (model `AuthAccount`): `account` is a bank
  account.

### Email

- `CHECK (email = lower(email))`, and one plain unique index, declared `@unique`. It replaces the
  index on `lower(email)`. The migration puts existing emails in lower case first.

### Secrets at rest, enforced by the database

| Column                    | Constraint                                                          |
| ------------------------- | ------------------------------------------------------------------- |
| `session.token`           | 43 base64url characters: a SHA-256, never the raw token of 32       |
| `verification.identifier` | 43 base64url characters: a SHA-256, never the purpose and its token |
| `auth_account.password`   | starts with `$argon2id$` (or null): never the default hash, scrypt  |

- `verification.storeIdentifier` is set to `'hashed'`.
- These constraints check a format, not a computation. They catch a lost setting, at the first
  write.

### Access

- No Row-Level Security: a session is looked up before its user is known (0009).
- `app_runtime` reads and writes `session` and `verification`, deletions included (sign-out, expired
  rows). It cannot delete a `user` (0009), nor an `auth_account`: nothing in the application removes
  a way to sign in.
- `session` and `auth_account` reference the user with `ON DELETE CASCADE`: purging a user, as
  `app_maintenance`, leaves neither behind.

## Alternatives considered

- **Asking for a name at sign-up**: one more personal datum, without a use.
- **A language column on the user**: useful to an email sent outside a request. None exists in the
  prototype; the column can come with the first one.
- **Two unique indexes, on `email` and on `lower(email)`**: the CHECK makes the second one redundant.
- **`citext`**: an extension, and a type Prisma does not know, for what a CHECK does.
- **Tests alone to guard the settings**: they cover the paths we think of; the constraint also covers
  a new path of Better Auth after an upgrade.
- **Row-Level Security on `session`**: the policy would need the user that the query is looking for.

## Consequences

- An upgrade of Better Auth that changes how it hashes identifiers fails at the first password reset,
  not silently: the integration tests of the identity module must cover it.
- `value` of `verification` holds the user id: a leak of the table tells who asked for a reset, but
  does not allow one.
- Any other write to `user` must put the email in lower case, or it is refused.
- `lower()` of PostgreSQL and `toLowerCase()` of JavaScript may differ outside ASCII: the sign-up
  contract must only accept ASCII emails. `z.email()` of Zod 4.6.7 does (checked); a test of the
  sign-up routes must keep it so.
- Changing the hash algorithm of passwords needs a migration of the CHECK first.
- 0029 stays valid, except that `user.email` has one unique index instead of two.
