# 0041. Accounts

- Status: Accepted
- Date: 2026-12-29

## Context

0004 gives an account one `OPENING`, at its tracking start date, and a computed balance. 0012 plans
`PUT /accounts/:id/opening`. It remains to say what the client sees of the opening, which corrections are allowed,
and what archiving an account means. Checked on PostgreSQL 18, **the database accepts**:

- an account without an opening;
- an opening at another date than `account.tracking_start_date`: the date is stored twice.

## Decision

### Routes

Under `/api/v1/workspaces/:workspaceId`. The model is the one of the categories (0040): names, order of the checks,
`{ items }`, no route for a single account, no deletion.

| Route                                 | Body                                       | Answer                             |
| ------------------------------------- | ------------------------------------------ | ---------------------------------- |
| `GET /accounts`                       |                                            | 200, all of them, by name          |
| `POST /accounts`                      | `name`, `kind`, `opening: {date, balance}` | 201, the account                   |
| `PUT /accounts/:accountId`            | `name`                                     | 200, the account; needs `If-Match` |
| `POST /accounts/:accountId/archive`   |                                            | 200, the account; needs `If-Match` |
| `POST /accounts/:accountId/unarchive` |                                            | 200, the account; needs `If-Match` |
| `PUT /accounts/:accountId/opening`    | `date`, `balance`                          | 200, the account; needs `If-Match` |

An account is always `{ id, name, kind, opening: { date, balance }, balance, archivedAt, version }`. Its kind and its
currency never change (`A1`): no `PUT` accepts them.

### Account and opening

- **They are one whole for the client**: created together, under one version, the one of the account, and one lock
  (`FOR UPDATE` on the account). The opening is an operation like the others in the database only.
- The opening is mandatory. Its balance may be zero, or below zero, whatever the kind.
- **Both dates are always written together (`A2`)**, by the repository of the accounts only. The one of the account
  serves the checks of the operations (lot 6).
- Correcting an opening:
  - **it does not come after another entry of the account (`A4`)**: 422 `OPENING_AFTER_FIRST_ENTRY`. The same day is
    allowed. The entries of voided operations do not count: they are in no balance, and one typed at a wrong date
    would block the correction for ever;
  - the amount is the one that the user gives. Recomputing it when older history is added (0004) comes with the
    operations.

### Balance

- The sum of the entries up to today, without the ones of voided operations, in one query for the whole list.
- "Today" is the day in the time zone of the workspace, which the ledger reads in the database
  (`WorkspaceCalendar`).
- **The balance is not part of the version**: it changes with the operations, and with the days. An `If-Match`
  protects the account, not its balance.
- **There is no total**: cash and net contributions do not add up (0007).

### Dates

- **No operation is dated in the future (`O6`)**: 422 `DATE_IN_FUTURE`, for the openings and for the operations to
  come.
- **A business date starts from 1900-01-01**, in `calendarDateSchema`: 400. It catches a year that was not typed to
  its end (`0202`). This completes 0039, which left the earliest date open.

### Archiving

- **Allowed whatever the balance**: a closed investment account often keeps net contributions. The web application
  warns the user.
- An archived account can be renamed, which frees its name, but **its opening no longer changes (`A5`)**: 422
  `ACCOUNT_ARCHIVED`. It would change its balance. Lot 6 extends this to every operation.

### Audit

One event for each change: `account.created`, `account.updated`, `account.opening_changed`, `account.archived`,
`account.unarchived`. The snapshots hold the account and its opening, never the balance, which is computed.

## Alternatives considered

- **Two versions, one for the opening**: two numbers to follow in the web application, for one form.
- **Dropping `account.tracking_start_date`**: both dates could not differ, at the price of a migration, and of
  reading the opening before each operation.
- **An optional opening, zero by default**: the date would be a guess, and it decides which operations are allowed.
- **Refusing to archive an account that is not at zero**: the user would invent an adjustment to close it.
- **Voided operations that block the opening**, as they lock the kind of a category (`K2`): a kind gives its meaning
  to an old line, a date of opening does not.
- **A balance in the audit events**: a second copy, which a later correction would make false.

## Consequences

- From lot 6, writing an operation locks its accounts with `FOR SHARE`, and checks `A4`, `A5` and `O6`.
- An account without its opening makes the list fail (500): hiding it would hide money.
- A `POST` sent again answers the balance of the first time: the web application reads the list afterwards.
