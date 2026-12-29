# 0038. Entity versions

- Status: Accepted
- Date: 2026-12-29

## Context

0012 wants an `ETag` and a `version` in the answers, and `If-Match` on every change: 428 when it is missing,
412 when it is stale. It says neither how a forgotten check is noticed, nor what comes first between the
version and the idempotency key (0023), which leaves open the `ETag` of a replayed answer.

Checked with NestJS 12 and PostgreSQL 18:

- a parameter decorator runs after the interceptors, so after the replay of 0023, and its error comes before
  those of the validation;
- **the same idempotency key with another `If-Match` replays the first answer**: the user would believe that
  they have archived an account which was restored in between.

Read in RFC 9110:

- section 9.3.4: the answer to a `PUT` must not have an `ETag`, unless the server saved exactly what it was
  sent;
- section 13.1.1: a server may answer 2xx to a stale `If-Match` when the change is already made, because the
  first answer was lost.

## Decision

### Requests

- **`If-Match: "3"`**: one version, between quotes. A list, `*` and weak tags (`W/"3"`) are valid in HTTP, but
  refused: they would change what the client has not read.

| Situation                                        | Status | Code                      |
| ------------------------------------------------ | ------ | ------------------------- |
| Missing or malformed header                      | 428    | `IF_MATCH_REQUIRED`       |
| The entity has changed since that version        | 412    | `CONCURRENT_MODIFICATION` |
| The change is already made, whatever the version | 200    |                           |

- 0011 gave one code for both failures. The first one is a mistake of the client, the second one a normal
  event that the user has to know about: they need two messages.
- **`@IfMatch()`** gives the version to the controller. **A route that needs it and does not have it answers
  500**, whatever the request, like an input without a Zod DTO (0022): the first test of the route shows it.
- The routes that need it, among those of a workspace: every `PUT`, `PATCH` and `DELETE`, and a `POST` whose path
  names what it acts on (`/accounts/:accountId/archive`). A creation (`POST /accounts`) does not.
- A change is a full `PUT`, with every property that can be changed, or a command. There is no `PATCH`.

### Comparison

- **The use case loads the entity with `FOR UPDATE`, then calls `expectVersion`** (`platform/application`). Of two
  simultaneous changes, the second one waits, reads the new version, and answers 412. An unknown entity answers
  404, whatever the version.
- **Before that, it looks whether what is asked for is already in place.** It then returns the entity as it is:
  no new version, no audit event (0024). A 412 is therefore always a real conflict, and a `PUT` whose answer was
  lost can be sent again.

### Answers

- The body of an entity has its `version`, and `VersionInterceptor` makes its `ETag` from it: no controller
  handles it. A list has no `ETag`.
- **The answer to a `PUT` has no `ETag`**: we clean names and add properties. Its body has the version. This
  amends 0012.
- The web application uses the `version` of the body, not the header: some proxies weaken the `ETag` of the
  answers that they compress.

### Idempotency

- The key is looked for first: a command sent again gets its first answer, although the version has changed since.
- A replayed answer gets its `ETag` from its body, so nothing more is stored. This settles the question of 0023.
- **`If-Match` is part of the request that a key identifies**: with another version, the key answers 422
  `IDEMPOTENCY_KEY_REUSED`. A request without `If-Match` keeps the fingerprint that it had.

## Alternatives considered

- **A global guard that requires the header**: it does not know which `POST` is a command, and the controller would
  still have to read the version.
- **A test that lists the routes with `@IfMatch()`**: the omission shows only if someone reads the list.
- **`UPDATE … WHERE version = …` alone**: no row changed means either a stale version or an unknown entity.
- **One code for 428 and 412**, as in 0011: one message for a bug and for a colleague's change.
- **Comparing in the web application after a 412**: one comparison to write for each form, and one more request.
- **`PATCH`**: a second style of writing, and an absent property would have to be told from an empty one.
- **An `ETag` on every answer**: against the RFC for a `PUT`, for a header that our only client does not read.

## Consequences

- Each use case that changes an entity has two tests of its own: a stale version, and a change already made.
  `@IfMatch()` guarantees that the version is read, not that it is compared.
- A new `POST` whose path names an entity needs `@IfMatch()`, even if it creates something from it. An exception
  would need its own decorator, and a reason.
- Someone who asks for a state that someone else has just set is told that it is done, which it is.
