# Data model draft (superseded)

Validated during the design phase (step 4) on PostgreSQL 16 with Prisma 7.10, then turned into real
migrations in lot 2. The schema of record is now `apps/api/prisma/` (`schema.prisma` and
`migrations/`), and the integration tests under `apps/api/test/integration/` cover every constraint.

The draft `schema.prisma` and `ledger_constraints.sql` were removed once applied; read them in the
history with `git show 03608d5:docs/design/data-model-draft/<file>`.

| File               | Content                                                                 |
| ------------------ | ----------------------------------------------------------------------- |
| `ledger_tests.sql` | psql script written against the draft schema; not maintained, see below |

Only its last part is still useful: the monthly balances and the C14 identity query, kept as a
reference for the dashboard read models and the C14 property test of lot 9. The script itself no
longer runs as is (it predates RLS, roles and the lot 2 schema changes). Remove this folder once
lot 9 has ported the query.
