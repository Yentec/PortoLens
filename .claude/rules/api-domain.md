---
paths:
  - 'apps/api/src/modules/*/domain/**'
---

# Domain layer rules (ADR 0004–0008, ADR 0011)

- Pure TypeScript: no NestJS decorators, no Prisma, no HTTP, no `@portolens/contracts`, no Node.js
  built-ins. Allowed: the same module's domain, `@portolens/primitives`, decimal.js.
- An operation is one whole with its entries and its lines. Each type has its own data and its own functions
  (`transaction.ts`, ADR 0045), which check its shape before any persistence. The transfers come with lot 7, the
  adjustments with lot 10:
  - `TRANSACTION`: one entry on a cash account, at least one line, sum of lines = entry amount;
  - `TRANSFER`: two entries, distinct accounts, same currency, opposite non-zero amounts,
    credit date ≥ debit date, no lines;
  - `OPENING` / `ADJUSTMENT`: one entry, no lines; the type never changes.
- Refund lines are positive lines in an `EXPENSE` category; a linked refund has the origin's
  category; refund status (`NONE`, `PARTIAL`, `FULL`, `EXCEEDED`) is computed, never stored.
- Violations throw typed domain errors carrying a stable `code` (e.g. `ACCOUNT_ARCHIVED`), named after
  the rule, without the name of the module.
- An aggregate without rules between its parts is immutable data and pure functions, not a class (ADR 0040): a
  change gives a new object, and the old and the new one are the snapshots of the audit event.
- Every rule gets a unit test whose name starts with its identifier (`O2: …`, `R1: …`), listed in
  `docs/invariants.md` (ADR 0037), in `apps/api/test/<module>/`: `domain-is-pure` refuses the import of
  Vitest in a `domain` folder; prefer fast-check property tests for arithmetic invariants.
- Always `await fc.assert(…)`: it is asynchronous since fast-check 5, and without `await` a false
  property leaves its own test green.
