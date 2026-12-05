---
paths:
  - 'apps/api/prisma/**'
  - '**/*.sql'
---

# Database and migration rules (ADR 0009, 0010)

- Workflow: edit `schema.prisma` → `prisma migrate dev --create-only` → review the generated SQL →
  append hand-written SQL (CHECK constraints, partial/expression indexes, deferred triggers, RLS
  policies, grants) → apply → run the tests. **Never `prisma db push`.** In npm scripts:
  `db:migrate:new -- --name <name>` (an empty migration when the schema has not changed), then
  `db:migrate` (`migrate deploy`, as in production). Never run `migrate dev` without
  `--create-only`: it applies the migration before review.
- Wrap every new migration in `BEGIN;` … `COMMIT;`: Prisma does not run a migration in one
  transaction, so a failure halfway would leave a partly migrated database (verified).
- Every PL/pgSQL function sets `SET search_path = pg_catalog, public, pg_temp`: otherwise a
  temporary table can shadow a table it reads (verified with the deferred structure check).
- Merged migrations are immutable and forward-only; each migration stays compatible with the
  previous application version (expand → migrate → contract for breaking changes).
- Every table with `workspace_id`: composite foreign keys `(workspace_id, …)`, RLS enabled **and**
  forced with a `tenant_isolation` policy on `current_setting('app.workspace_id', true)`.
- Set `onUpdate` and `onDelete` explicitly on every relation (`NoAction` by default; Prisma would
  otherwise use `CASCADE` on update).
- Money columns `Decimal @db.Decimal(19, 4)`; business dates `@db.Date`; instants
  `@db.Timestamptz(3)`; ids `@db.Uuid` without database default.
- Start from the validated draft in `docs/design/data-model-draft/`.
