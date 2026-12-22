# 0024. Audit log

- Status: Accepted
- Date: 2026-12-19

## Context

0011 puts the audit in `platform` and an audit event at the end of the write path, and 0010 makes
`audit_event` append-only. Still open: who writes an event, what it holds, and how events are named.

Checked on PostgreSQL 18 and with the existing schema:

- `occurred_at` defaults to the start of the transaction: all the events of a request share it;
- `Money`, `CalendarDate` and `Date` reach `jsonb` through their `toJSON`: an amount stays a string.

## Decision

- **`AuditLog`** (`platform/application`) is a port, like `IdGenerator`, implemented by
  `PrismaAuditLog`. It joins the ports of 0011 and 0021. Use cases call
  `record({ action, entityId, before?, after? })` once the change is saved.
- The event is written in the transaction of the request (0021): it is committed with the change, or
  not at all. A request replayed by its idempotency key (0023) does not run, so it adds no event.
- The user, the workspace and the request identifier come from `RequestContext`, never from the
  caller. `request_id` is the `X-Request-Id` of the response (0020).
- **Actions** read `<entity>.<past participle>` in lower case, e.g. `operation.voided`. Another
  format throws. `entity_type` is the first part, derived and never given. There is no closed list:
  `platform` would have to know the entities of every module.
- **`before` and `after` are snapshots of the whole aggregate.** `before` is `NULL` for a creation,
  `after` for a deletion.
- The history of an entity is read by `id` (UUIDv7, increasing), not by `occurred_at`.
- Snapshots hold amounts and labels: they stay in the database, under Row-Level Security, and never
  reach the logs (0013).

## Alternatives considered

- **Storing differences only**: smaller, but the history must be replayed to be read, and depends on
  how differences were computed at the time.
- **Database triggers**: they would miss nothing, but they see rows and not aggregates, and know
  neither the intent (`voided`, `archived`) nor the request.
- **Refusing a write that leaves no event**: a `PUT` that changes nothing has nothing to record.
- **A concrete class in `platform/application`**: SQL in that layer, and no way to replace it in the
  unit tests of a use case.

## Consequences

- Nothing detects a use case that forgets its event: each one has a test for it.
- A change can be traced from the response the user received to the event, through one identifier.
- Background jobs have no request: how they record their events is decided with them (lot 11).
- The log grows by about one aggregate, twice, per change; the purge of a workspace removes it.
