# 0045. Transactions

- Status: Accepted
- Date: 2026-12-29

## Context

0004 gives the shape of a `TRANSACTION`, and 0012 its payload. It remains to say what is mandatory, where each rule
is checked, which locks a write needs, and what happens before the opening of an account.

Checked on PostgreSQL 18, **the database accepts** a transaction on an archived account, older than the opening, dated
in the future, in an archived category or without a label: only our code refuses them.

**0004 cannot be applied as it is.** It moves the opening back when older history is added, keeping the most recent
known balance fixed. Take an account opened at 1,000 on January 1:

| Added              | Opening              | Balance on January 1 |
| ------------------ | -------------------- | -------------------- |
| Nothing yet        | 1,000 on January 1   | 1,000                |
| −50 on December 20 | 1,050 on December 20 | 1,000                |
| −30 on December 25 | 1,050 on December 20 | **970**              |

The second date is allowed by then, and nothing remembers the balance that was known.

Checked too, with two requests at once:

- without a lock, an account can be archived between the moment it is read and the moment the operation is written;
- with `FOR SHARE`, two operations on one account do not wait for each other, while a change of the account does;
- **`FOR SHARE` followed by a change of the same account is a deadlock** as soon as two requests do it.

## Decision

### Routes

Under `/api/v1/workspaces/:workspaceId`.

| Route                                | Answer                                          |
| ------------------------------------ | ----------------------------------------------- |
| `POST /transactions`                 | 201, the transaction                            |
| `PUT /transactions/:transactionId`   | 200, the transaction; needs `If-Match`          |
| `GET /operations/:operationId`       | 200, a transaction or the opening of an account |
| `POST /operations/:operationId/void` | 200, the operation; needs `If-Match`            |

- **An unknown account or category answers 404**, as 0011 wants for a resource, without telling which one. Neither is
  ever deleted (0040, 0041), so the web application cannot send one.
- Events: `operation.created`, `operation.updated`, `operation.voided`, with the transaction and its lines (0024).

### Content

The request has every property, for a creation as for the full `PUT` of 0012:
`{ accountId, date, amount, label, note, isFixed, lines: [{ categoryId, amount, note }] }`.

- **The label is mandatory**: from 1 to 200 characters, cleaned like a name (0040).
- A note is `null` or at most 500 characters, on the transaction and on each line. An empty one becomes `null`.
- From 1 to 50 lines, in the order of the user. Lines of opposite signs (a purchase and its discount) and several
  lines in one category are allowed.
- `isFixed` is allowed on an income too: the dashboard only counts it on expenses (0008).

The answer is `{ id, type, accountId, date, amount, label, note, isFixed, lines, voidedAt, version }`. It has the
identifiers of the account and of the categories, not their names: the web application has both lists already.
**An opening is `{ id, type, accountId, date, amount }`, without a version**: it is corrected with the one of its
account (0041), and another number would be sent instead by mistake.

### Rules

One function of the domain checks everything, on immutable data (0040): the use case gives it the account, the
categories and the day.

| Rule                                               | Status | Code                                |
| -------------------------------------------------- | ------ | ----------------------------------- |
| The account is not archived (`A5`)                 | 422    | `ACCOUNT_ARCHIVED`                  |
| It is not an investment account (`A3`)             | 422    | `TRANSACTION_ON_INVESTMENT_ACCOUNT` |
| The date is not in the future (`O6`)               | 422    | `DATE_IN_FUTURE`                    |
| It is not before the opening of the account (`A4`) | 422    | `DATE_BEFORE_OPENING`               |
| A line is not put in an archived category (`K3`)   | 422    | `CATEGORY_ARCHIVED`                 |
| No amount is zero (`M1`)                           | 400    | `VALIDATION_FAILED`, with the field |
| The lines add up to the amount (`O2`)              | 422    | `LINES_NOT_BALANCED`                |

- **The contract refuses a zero too**, to name the line to correct. The domain has its own code for it, `AMOUNT_ZERO`:
  it does not count on its callers.
- The sum is checked by the domain only: no field is wrong by itself.

### Corrections

The `PUT` has the body of the creation. A line with its `id` is changed, one without is created, a missing one is
removed, and the order is the one of the request.

- **The rules of the account and of the date (`A3`, `A4`, `A5`, `O6`) apply only when the movement changes**: the
  account, the date or the amount. An operation of an archived account can be described or split in another way, which
  leaves its balance as it is. Otherwise, neither the account that it leaves nor the one that it reaches may be
  archived.
- **A line keeps the archived category that it had**, even with another amount. `K3` is for a line that is new, or that
  changes its category.
- **A voided operation no longer changes (`O7`)**: 422 `OPERATION_VOIDED`.
- The checks come in the order of 0040. An opening is not a transaction: 404.
- **"Already as asked" compares the lines by their place and their content**, and by their `id` when there is one. A
  request sent again does not know the `id` that the first one gave to a new line: it would get a 412 against its own
  change.
- The same `id` twice answers 400, one that is not of this transaction 404.
- **`idSchema` gives every identifier in lower case**, as the database writes them. In capitals, an archived category
  would not have been recognised.

### Voiding

- **It is final.** The operation keeps its lines and stays in the history, but counts in no balance (0004). The web
  application asks for a confirmation.
- An opening is never voided (`O4`): 422 `OPENING_NOT_VOIDABLE`, whatever the version, since it has none.
- An operation of an archived account is not either (`A5`): its balance would change.
- An operation that is voided already is answered as it is.

### Locks

- **The operation that changes, `FOR UPDATE`, then its accounts, then the categories, both in the order of their
  identifiers and `FOR SHARE`** (`hold`), before any rule is checked. The changes of an
  account or a category take it `FOR UPDATE` (`load`), and so wait for the operation, or the operation for them.
- A use case never changes what it has only held.
- `K2` would hold without the lock on the categories: the foreign key of a line makes a change of the category wait.
  `K3` would not.

### Older history

- **An operation older than the opening of its account is refused.** The user first corrects the opening (0041): its
  date, and the balance on that day. The day of the opening itself is allowed.
- Recomputing the opening waits for the checkpoints (lot 10), which remember a known balance. This amends 0004.

## Alternatives considered

- **A class that cannot hold an unbalanced transaction**: conversions for the database and the audit log, and a second
  style beside the accounts and the categories.
- **An optional label**: easy to allow later, while the opposite would leave operations without one.
- **Longer notes**: with 1,000 characters each, 50 lines in French exceed the 100 kB that the API reads.
- **Moving the opening at each older operation**: the known balance is lost, as shown above, and two operations on one
  account would have to wait for each other.
- **A column for the known balance**: right, but a migration, and a second version of the checkpoints.

- **422 with a code of its own for an unknown account or category**: two messages that nobody would ever read.

- **Refusing any correction on an archived account**: simpler, but the user would have to restore it only to put an old
  expense in another category.
- **Identifiers of new lines given by the client**: a request sent again would be easy to recognise, but 0005 leaves
  them to the API.
- **A way back from a voiding**: the account may have been archived since, or its opening moved after the operation,
  which the database accepts although `A4` no longer holds. Every rule would have to be checked again, to save typing
  one operation. It can be added later: nothing is lost.

## Consequences

- With the refunds (lot 8), an expense that has one can no longer be voided, nor lose its line (0006).
- The database moves the lines away before it writes their places: two lines never share one, even for a moment.
- To add older history, the user has to know the balance of the account at an earlier date.
