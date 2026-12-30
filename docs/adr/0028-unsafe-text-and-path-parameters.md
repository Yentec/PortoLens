# 0028. Unsafe text and path parameters

- Status: Accepted, identifiers in lower case added by [0045](0045-transactions.md)
- Date: 2026-12-24

## Context

0022 validates every request input with its Zod schema and answers 400 `VALIDATION_FAILED` to an
invalid one. Lot 3 left two gaps.

**Text that PostgreSQL cannot store.** A schema that accepts any string also accepts it, and the
request then fails in the database with a 500. Checked with PostgreSQL 18, `pg` 8.23 and
Express 5.3:

| Received                         | `text` column                           | `jsonb` column (audit, idempotency) |
| -------------------------------- | --------------------------------------- | ----------------------------------- |
| NUL character (`\u0000`)         | refused, SQLSTATE `22021`               | refused, SQLSTATE `22P05`           |
| Lone UTF-16 surrogate (`\ud800`) | **stored as U+FFFD, without any error** | refused, SQLSTATE `22P02`           |

- A NUL character reaches the API through the path (`%00`), the query string (names and values) and
  a JSON body (keys and values). A lone surrogate only through a JSON body: Express answers 400 to
  one in the path, and the query parser already replaces it with U+FFFD.
- `JSON.parse` accepts a 100 kB body that nests arrays 49,000 levels deep; a recursive walk of that
  value overflows the call stack (`RangeError`, so a 500).
- `String.prototype.isWellFormed` detects lone surrogates, not NUL characters.

**Malformed identifiers in a path.** `/accounts/not-a-uuid` answers 400, while an unknown account,
or one of another workspace, answers 404 (0009, 0011). The membership guard of 0013 reads
`:workspaceId` before the pipes run (0022) and answers 404 to a workspace it cannot find, a
malformed one included: the same request would get either status depending on who checks it.
PostgreSQL also accepts forms of UUID that Zod refuses (no hyphens, braces).

## Decision

### Unsafe text

- `ZodValidationPipe` refuses every body, query and path input that holds a NUL character or a lone
  surrogate, in a value or in a key, whatever its schema says. No schema has to remember it.
- It walks the input **as received**, not the parsed value: a key that the schema rejects or drops,
  and the values of a loose object, are checked too.
- The walk is iterative and keeps no copy of the path of each value, so that depth costs neither
  stack nor quadratic memory.
- The answer is the 400 `VALIDATION_FAILED` of 0022, one error per unsafe string at its own path:
  `invalid_format` for a value, `invalid_key` for a key. These errors come first, followed by those
  of the schema, within the limit of 50. In a path parameter, the next section applies.

### Path parameters

- **A path parameter that fails its schema answers 404 `NOT_FOUND`**, exactly as an unknown route or
  resource: no `errors` member, nothing logged. A path that names nothing is a resource that does
  not exist. This replaces, for path parameters only, the 400 of 0022; bodies and query strings keep
  it.
- The pipe throws `NotFoundError` (`platform/application`), which `platform/http/problem.ts` maps to 404. Guards and use cases throw the same error for an unknown resource or one of another
  workspace.
- **`idSchema`** (`packages/contracts`) describes an identifier: a UUID in its hyphenated form, any
  version. Path DTOs use it; the membership guard checks `:workspaceId` with it before querying.

## Alternatives considered

- **A `text()` schema that refuses unsafe text**: it would have to be used in every schema, and
  covers neither keys nor records.
- **A `reviver` for the JSON parser**: covers neither the path nor the query string.
- **Mapping SQLSTATE `22021` and `22P05` to 400**: the transaction is already aborted, the client
  does not learn where the value is, and a lone surrogate in a `text` column is stored altered
  without any error.
- **Replacing the characters** (U+FFFD, stripping NUL): the API would store something else than what
  it was sent, silently.
- **Keeping 400 for malformed identifiers**: two statuses for the same request, depending on whether
  the guard or the pipe sees it first.
- **404 only for parameters marked as identifiers**: a marker to remember on every schema, for path
  parameters that are all identifiers anyway.
- **Only UUIDv7 in `idSchema`**: no identifier of another version exists, so the stricter check
  changes no answer.

## Consequences

- Every input that reaches a controller can be stored by PostgreSQL as it is.
- Each input is walked once more; a body is at most 100 kB.
- Inputs that do not go through the pipe (path parameters read by a guard, headers) must be checked
  where they are read. Node.js already refuses a NUL character in a header.
- A path parameter that is not an identifier (a year, a month) would answer 404 when invalid. Such
  values belong in the query string.
- A path DTO that does not match its route answers 404 to every request of that route: its first
  test shows it.
