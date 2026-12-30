# Invariants

The rules that must always hold, with the identifier that tests, code and migrations use to name them
(ADR 0037). The ADR is the source of each rule: this register only sums it up.

- An identifier never changes its meaning, and is never given to another rule. Gaps mean nothing.
- A rule joins this register in the same commit as its first test, whose name starts with the identifier.
- `apps/api/test/invariants.spec.ts` reads the tables below: keep the identifier in the first column.

## Families

| Letter | Family                                                       |
| ------ | ------------------------------------------------------------ |
| `A`    | Accounts                                                     |
| `C`    | Edge cases of the dashboard                                  |
| `K`    | Categories (`K1` applies to the names of accounts too)       |
| `M`    | Money                                                        |
| `O`    | Operations: the shape of each type, in the order of ADR 0004 |
| `R`    | Refunds                                                      |
| `T`    | Tenancy                                                      |

## In force

"Database" is the safety net of ADR 0010. The domain and the use cases check the same rules first, from
the lot that writes these data: add them here when they do.

| Id   | Rule                                                                                                                                                        | ADR        | Enforced by                                        |
| ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | -------------------------------------------------- |
| `A1` | The kind and the currency of an account never change                                                                                                        | 0004       | Contracts, database (the kind, once it is used)    |
| `A2` | The opening of an account is dated the day when its tracking starts                                                                                         | 0004, 0041 | Repository                                         |
| `A3` | An `INVESTMENT` account accepts no `TRANSACTION`                                                                                                            | 0007       | Domain, database                                   |
| `A4` | No entry of an account is older than its opening, except those of voided operations                                                                         | 0041, 0045 | Domain (openings, transactions)                    |
| `A5` | The balance of an archived account no longer changes                                                                                                        | 0041, 0045 | Domain (openings, transactions)                    |
| `K1` | The name of an account, or of a category, is unique in its workspace, whatever its case                                                                     | 0006, 0040 | Use cases, database                                |
| `K2` | The kind of a category no longer changes once a line uses it, even the one of a voided operation                                                            | 0006, 0040 | Use case                                           |
| `K3` | A line is not put in an archived category: only the ones that had it keep it                                                                                | 0006, 0045 | Domain                                             |
| `M1` | The amount of an entry or a line is not zero, except the one of an `OPENING`                                                                                | 0004, 0010 | Contracts, domain (transactions), database         |
| `M2` | An amount has no more decimals than its currency (2 for EUR), and is never rounded to fit                                                                   | 0005       | `Money`, contracts, database                       |
| `M4` | EUR is the only currency (prototype)                                                                                                                        | 0005       | `Currency`, contracts, database                    |
| `M5` | An amount that the API receives is at most 999,999,999,999.99, either side of zero                                                                          | 0039       | Contracts                                          |
| `O1` | The type of an operation never changes                                                                                                                      | 0010       | Database                                           |
| `O2` | A `TRANSACTION` has one entry and at least one line, and its lines add up to its entry                                                                      | 0004       | Domain, database                                   |
| `O3` | A `TRANSFER` has two entries, on distinct accounts of the same currency, whose amounts cancel out; it is not credited before it is debited, and has no line | 0004, 0007 | Database                                           |
| `O4` | An `OPENING` has one entry and no line; an account has only one, which is never voided                                                                      | 0004, 0037 | Database                                           |
| `O5` | An `ADJUSTMENT` has one entry and no line                                                                                                                   | 0004       | Database                                           |
| `O6` | No operation is dated after today, in the time zone of the workspace                                                                                        | 0005, 0041 | Domain (openings, transactions)                    |
| `O7` | A voided operation no longer changes                                                                                                                        | 0045       | Domain (transactions)                              |
| `R1` | A linked refund is positive                                                                                                                                 | 0006       | Database                                           |
| `R2` | A linked refund has the category of its origin, and follows it when it changes                                                                              | 0006       | Database                                           |
| `R3` | The origin of a refund is never itself a refund                                                                                                             | 0006       | Database (only that a line does not refund itself) |
| `T1` | A request reads and writes the data of its workspace only                                                                                                   | 0009       | Database (Row-Level Security)                      |
| `T2` | No row refers to a row of another workspace                                                                                                                 | 0009       | Database (composite foreign keys)                  |

## Reserved

Defined by an ADR, without a test yet.

| Id    | Rule                                                                          | ADR  | Expected |
| ----- | ----------------------------------------------------------------------------- | ---- | -------- |
| `C14` | Every month, Δ cash = Savings − Invested + Openings + Adjustments + InTransit | 0008 | Lot 9    |
