# 0020. Request identifier and logs

- Status: Accepted
- Date: 2026-12-15

## Context

0013 requires that logs carry a `requestId` and never amounts, labels, emails or tokens. It does not
say where the identifier comes from, how it reaches every log line, or what a request log contains.
0019 keeps error messages out of the logs; the paths and query strings of requests can hold the same
data (search filters, labels in a path).

## Decision

### Identifier

- The API generates a UUIDv7 for every request (`IdGenerator`), as the very first step, before the
  body is parsed: every response has one, errors included.
- An `X-Request-Id` sent by the client is ignored: a client never chooses the identifier of our logs
  and audit events. Accepting the one of a trusted proxy is decided with the hosting (lot 12).
- It is returned in the `X-Request-Id` header of every response and in the `requestId` member of
  every Problem Details body (0019), so that a user can quote it.

### Request context

- `RequestContext` (`AsyncLocalStorage`, 0003) holds the request being handled; it is available
  down every asynchronous call of the request. Reading it outside of a request is a bug and throws.
- It only holds the identifier for now; the user and the workspace join it with the unit of work.
- Callbacks of shared resources run outside of it (`requestContext.outside`): a pooled connection
  keeps the context of the request that opened it (verified), so its later events would name an
  unrelated request.

### Logs

- `RequestLogger`, the NestJS console logger installed by `configureApp`, adds the identifier of the
  current request to every line. Code never adds it by hand.
- One access line per request, once its response is sent: method, **route template**, status (or
  `aborted`) and duration, e.g. `GET /api/v1/workspaces/:workspaceId/operations 200 12 ms`. Never the
  path or the query string received. A path that matches no route is written `(unknown route)`, a
  request rejected before routing `(not routed)`.
- The health probes (`/api/health`, `/api/health/ready`) have no access line: the hosting platform
  calls them every few seconds, and their failures are logged anyway.

## Alternatives considered

- **Reusing a valid `X-Request-Id` of the client**: a client could give the same identifier to many
  requests and blur the traces.
- **Adding the identifier to messages by hand**: it would be forgotten.
- **`nestjs-cls`**: rejected by 0003; the context is a few lines of `AsyncLocalStorage`.
- **Logging the path with its identifiers**: they are not personal data, but the same field would
  also receive search text and arbitrary unknown paths.

## Consequences

- A user, a log line and, later, an audit event can be matched through one identifier.
- Lines written outside of a request (startup, shutdown, pool events) have no identifier.
- Access lines do not tell which resource was requested; the audit log does, for writes.
