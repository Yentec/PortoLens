# 0037. Invariant identifiers

- Status: Accepted
- Date: 2026-12-29

## Context

0000 asks that the identifiers of invariants (`T1`, `O2`, `C14`…) be reused in the names of the tests, and
0015 that each of them have at least one test. Tests, migrations and code cite sixteen identifiers, but
only `C14` is defined, in 0008. The definitions of the design phase were not kept: the history of the
repository holds citations only.

- `O2`, `O3` and `O4` follow the order of the table of 0004: `O5`, cited by a migration, is `ADJUSTMENT`.
- `P4` was the number of a design decision, not of a rule.
- `R4` was only an example in our instructions.
- Several rules are tested without any identifier, and nothing checks what 0015 asks for.
- The database refuses to void an opening, which no ADR says.

The list has to grow with each lot, but an accepted ADR is not rewritten (0000).

## Decision

### Identifiers

- **`docs/invariants.md` lists every identifier** with its rule in one sentence, the ADR it comes from
  and what enforces it. It is a living document. The ADR stays the source of the rule: when they differ,
  the register is wrong.
- An identifier is the letter of a family and a number: `A` accounts, `C` edge cases of the dashboard,
  `K` categories, `M` money, `O` operations, `R` refunds, `T` tenancy.
- **An identifier never changes its meaning, and is never given to another rule.** A gap in the numbers
  means nothing: a new rule may take a number that was never used.
- **An identifier joins the register in the same commit as its first test**, like an error code (0019).
  The register announces no future rule. `C14` is the only one reserved: 0008 and 0015 define it, and its
  test comes with the dashboard.
- **The name of a test starts with the identifier** that it covers: `O2: a transaction without lines`.
- `apps/api/test/invariants.spec.ts` checks it: every identifier cited in `apps/` and `packages/` is in
  the register, and every identifier of the register has a test.

### Identifiers settled here

- `O1`: the type of an operation never changes. `O5`: the shape of an `ADJUSTMENT`. `T1`: a request reads
  and writes the data of its workspace only.
- `P4` becomes `R2`. `R4` has no meaning yet.

### Openings

- **An opening is never voided.** Its account would have no starting balance left, while every account
  has one (0004). A wrong opening is corrected instead, with `PUT /accounts/:id/opening` (0012).

## Alternatives considered

- **The list in this ADR**: out of date with the first rule added, since it could not be edited.
- **Completing 0004 to 0010**: an accepted ADR is not rewritten.
- **Numbering the rules of the next lots now**: guesses about rules that are not designed yet.
- **Names instead of numbers** (`transaction-balanced`): clearer alone, but tests, migrations and error
  messages already use the numbers, and merged migrations cannot change.
- **No check**: identifiers were cited for four lots without a definition, and nobody was warned.

## Consequences

- A new rule needs a line in the register and a test, or the unit tests fail.
- The check reads the text of the files: it proves that a test has the name of a rule, not that it tests it
  well. Counter-tests remain necessary.
- The milestones of the roadmap are no longer called `M1` to `M3`, which are identifiers of the money
  family.
