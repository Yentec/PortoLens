# 0028. Unsafe text and path parameters

- Status: Accepted
- Date: 2026-12-24

## Context

0022 validates every request input with its Zod schema. Lot 3 left one gap: a schema that accepts
any string also accepts text that PostgreSQL cannot store, and the request then fails in the
database with a 500.

Checked with PostgreSQL 18, `pg` 8.23 and Express 5.3:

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
  of the schema, within the limit of 50.

## Alternatives considered

- **A `text()` schema that refuses them**: it would have to be used in every schema, and covers
  neither keys nor records.
- **A `reviver` for the JSON parser**: covers neither the path nor the query string.
- **Mapping SQLSTATE `22021` and `22P05` to 400**: the transaction is already aborted, the client
  does not learn where the value is, and a lone surrogate in a `text` column is stored altered
  without any error.
- **Replacing the characters** (U+FFFD, stripping NUL): the API would store something else than what
  it was sent, silently.

## Consequences

- Every input that reaches a controller can be stored by PostgreSQL as it is.
- Each input is walked once more; a body is at most 100 kB.
- Inputs that do not go through the pipe (path parameters read by a guard, headers) must be checked
  where they are read. Node.js already refuses a NUL character in a header.
