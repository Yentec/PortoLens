---
paths:
  - 'apps/api/prisma/**'
  - '**/*.sql'
  - 'apps/api/test/integration/**'
---

# Database and migration rules (ADR 0009, 0010)

- Workflow: edit `schema.prisma` → `prisma migrate dev --create-only` → review the generated SQL →
  append hand-written SQL (CHECK constraints, partial/expression indexes, deferred triggers, RLS
  policies, grants) → apply → run the tests. **Never `prisma db push`.** In npm scripts:
  `db:migrate:new -- --name <name>` (an empty migration when the schema has not changed), then
  `db:migrate` (`migrate deploy`, as in production). Never run `migrate dev` without
  `--create-only`: it applies the migration before review.
- When Prisma warns about a change (a new unique constraint, for example), `db:migrate:new` asks for
  a confirmation and fails without an interactive terminal. Write the SQL with this command, run in
  `apps/api`, and put it in a new `<timestamp>_<name>/migration.sql`:
  `npx prisma migrate diff --from-migrations prisma/migrations --to-schema prisma/schema.prisma --script`.
- Wrap every new migration in `BEGIN;` … `COMMIT;`: Prisma does not run a migration in one
  transaction, so a failure halfway would leave a partly migrated database (verified).
- Every PL/pgSQL function sets `SET search_path = pg_catalog, public, pg_temp`: otherwise a
  temporary table can shadow a table it reads (verified with the deferred structure check).
- Merged migrations are immutable and forward-only; each migration stays compatible with the
  previous application version (expand → migrate → contract for breaking changes).
- Every table with `workspace_id`: composite foreign keys `(workspace_id, …)`, RLS enabled **and**
  forced with a `tenant_isolation` policy on `workspace_id = app_workspace_id()` (`USING` and
  `WITH CHECK`). Read the request context through `app_workspace_id()` / `app_user_id()`, never
  `current_setting(...)::uuid` directly: after a transaction-local `set_config`, the setting is
  `''` on the pooled connection and the cast fails.
- New tables get `SELECT, INSERT, UPDATE, DELETE` for `app_runtime` through default privileges:
  revoke what a table must not allow in its own migration (e.g. append-only logs). New functions
  are not executable by `PUBLIC`: grant `EXECUTE` to `app_runtime` when a policy or a trigger
  function calls them (trigger functions themselves need no grant).
- `ON DELETE CASCADE` runs with the rights of the table owner: revoking `DELETE` on a table does not
  protect its rows while the role can delete a parent row (verified with `workspace` and
  `audit_event`). Revoke it on the parent too.
- Set `onUpdate` and `onDelete` explicitly on every relation (`NoAction` by default; Prisma would
  otherwise use `CASCADE` on update).
- Money columns `Decimal @db.Decimal(19, 4)`; business dates `@db.Date`; instants
  `@db.Timestamptz(3)`; ids `@db.Uuid` without database default.
- `pg_catalog` is searched first and has a `line` type: write `public."line"` wherever the table
  name is used as a type (`NULL::public."line"`).

## Testing RLS and privileges (verified in lot 2)

- The RLS `WITH CHECK` runs before the CHECK, unique and foreign key constraints: a test that
  expects a constraint violation must write in the row's own workspace, or it gets the RLS error.
- When an `UPDATE`'s `WHERE` (or `RETURNING`) reads columns, the new row must also pass the
  `SELECT` policies (`USING`): a policy written for `UPDATE` alone does not decide the outcome.
- SQLSTATE 42501 covers both an RLS violation and a missing privilege: assert the message too.

## Schema of record

- The schema of record is `apps/api/prisma/schema.prisma` with its migrations: the design draft in
  `docs/design/data-model-draft/` is superseded and no longer maintained.
