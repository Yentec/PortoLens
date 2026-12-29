# 0023. Idempotency keys

- Status: Accepted, requests without a workspace amended by [0035](0035-workspace-creation.md),
  `ETag` and `If-Match` by [0038](0038-entity-versions.md)
- Date: 2026-12-18

## Context

0012 requires an `Idempotency-Key` on every `POST`, and the replay of the stored response for the
same key and payload. 0011 names `IDEMPOTENCY_KEY_REUSED`, and the `idempotency_key` table exists
(primary key `workspace_id, key`; the response is mandatory). Still open: the format of the key,
what makes two requests the same, what happens when they run at the same time, and what is kept.

The reference is the IETF draft `draft-ietf-httpapi-idempotency-key-header`, read in its revision 09
(November 2026): the value is a Structured Field String (RFC 9651), a UUID is recommended, and the
server should answer 400 without a key, 422 to a key reused with another payload and 409 while the
first request is running. It defines no header for a replayed response.

## Decision

### Scope

- `IdempotencyInterceptor` (global) applies to every `POST` that has a tenant, inside the transaction
  of the request (0021). No route declares anything, so none can forget it.
- A `POST` without a tenant (creating a workspace, signing in) is decided with those routes (lot 4).

### Key

- `Idempotency-Key: "8e03978e-40d5-43e8-bc93-6894a57f9324"`: a UUID **between quotes**.

| Situation                                                   | Status | Code                      |
| ----------------------------------------------------------- | ------ | ------------------------- |
| Missing or malformed key                                    | 400    | `IDEMPOTENCY_KEY_INVALID` |
| Key already used for another request                        | 422    | `IDEMPOTENCY_KEY_REUSED`  |
| A request with the same key is running: send it again later | 409    | `IDEMPOTENCY_KEY_IN_USE`  |

### Same request

- Two requests are the same when the SHA-256 of their canonical JSON (no spaces, sorted keys) is:
  method, URL **received** (path and query string), user and body.
- The URL and not the route template: voiding two operations with one key are two requests.
- The user, because the table has no user column: in a household, a member must never receive the
  response given to another one.

### Course

1. Take a PostgreSQL advisory lock on the workspace and the key, without waiting: 409 if it is held.
   It is released at the end of the transaction, once the response is visible to others.
2. Look for a response that has not expired: replay its status and body without running the
   controller, or answer 422 when the request is another one.
3. Otherwise run the controller, and store the status and the body it answers.

- **The key follows the transaction, not the status.** An error that is thrown rolls back everything,
  the key included: nothing was written, so the request can safely run again. Any response that is
  returned is stored, even one that is not a 2xx: its writes are committed, and running the request
  again would write twice.
- A key is valid for 24 hours, by the clock of the database. An expired one is ignored, then
  replaced; the purge comes with lot 11.
- Response headers are not stored: to review when `ETag` arrives (lot 5).

## Alternatives considered

- **Storing the key in its own transaction**: a crash between the two would run the request twice.
- **Relying on the primary key alone**: the second request would do all its work, then fail with a
  unique violation that aborts its transaction.
- **Waiting for the first request instead of answering 409**: it would hold a second connection of
  the pool, for up to 5 seconds.
- **Storing 2xx responses only**: a controller that returned another status without throwing would
  commit its writes without their key.
- **Hashing the raw body**: another order of keys would look like another request.
- **Any string as a key**: short keys (`payment-1`) would collide between two intents.
- **An `Idempotent-Replayed` header**, as Stripe does: not in the draft, and nothing would read it.

## Consequences

- A `POST` can be retried after a timeout without writing twice.
- The client creates one key per user intent and keeps it for its retries (0027).
- Clients must send the quotes, which many examples of this header omit.
- Every `POST` costs three more statements. Responses, which hold amounts and labels, stay in the
  table under Row-Level Security until the purge.
- A replayed body has the same data, but `jsonb` does not keep the order of its keys.
