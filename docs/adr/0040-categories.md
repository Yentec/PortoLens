# 0040. Categories

- Status: Accepted, reason of the lock on the categories corrected by [0045](0045-transactions.md): `K2` holds without
  it, `K3` does not
- Date: 2026-12-29

## Context

0006 gives the rules of the categories: a unique name, a kind that no longer changes once used, archived rather
than deleted. It leaves open what "used" means, what an archived category still allows, and the API. The first
business code of `ledger` also sets a model for the accounts. Checked on PostgreSQL 18:

- after a unique violation, the transaction is aborted: **the error alone cannot tell whether the name belongs to
  an archived category**, which the user may not see;
- `é` can be one character, or `e` followed by an accent: both look the same, and the unique index accepts both;
- the collation of the database puts `Énergie` between `eau` and `Épargne`.

## Decision

### Routes

Under `/api/v1/workspaces/:workspaceId`. A category is `{ id, name, kind, archivedAt, version }`.

| Route                                    | Body           | Answer                              |
| ---------------------------------------- | -------------- | ----------------------------------- |
| `GET /categories`                        |                | 200, `{ items }`                    |
| `POST /categories`                       | `name`, `kind` | 201, the category                   |
| `PUT /categories/:categoryId`            | `name`, `kind` | 200, the category; needs `If-Match` |
| `POST /categories/:categoryId/archive`   |                | 200, the category; needs `If-Match` |
| `POST /categories/:categoryId/unarchive` |                | 200, the category; needs `If-Match` |

- **The list has every category, archived ones included**, in the order of their names. There are a few dozen, and
  old operations need the archived ones. It has the versions too: there is no route for a single category.
- **A list is an object, `{ items }`**, never an array: a cursor can join it later (0012).
- There is no deletion: a mistake is renamed, a useless category is archived.

### Names

- From 1 to 100 characters, without the spaces around them, **in the Unicode form NFC**. The contract does it
  (`nameSchema`), for the accounts too.
- **A use case looks for the name before it writes**, with the expression of the unique index (`K1`):
  - 409 `CATEGORY_NAME_TAKEN`;
  - 409 `ARCHIVED_CATEGORY_NAME_TAKEN` when an archived category has it: it can be restored instead.
- Two simultaneous requests may both find the name free. The index then decides, and the repository turns its error
  into `CATEGORY_NAME_TAKEN`: the name has just been taken, so by a category in use.
- A category can take its own name again, in another case.

### Changes

- **The kind no longer changes once a line uses the category (`K2`)**: 422 `CATEGORY_KIND_LOCKED`. The lines of a
  voided operation count: it stays in the history, which must keep its meaning. The use case checks it while it
  holds the category with `FOR UPDATE`, so that no line arrives in between. The database does not check it.
- **An archived category can still be changed**: archived only means that it is no longer offered. Renaming it frees
  its name.
- The checks come in this order: unknown (404), already as asked (200), stale version (412, 0038), then the rules
  (409, 422).

### Domain and audit

- **An aggregate without rules between its parts is immutable data and pure functions**, not a class. A change gives
  a new object: the old and the new one are the snapshots of the audit event (0024).
- Events: `category.created`, `category.updated` (name, kind or both), `category.archived`, `category.unarchived`.

## Alternatives considered

- **Only turning the error of the index into a 409**: one query less, but one message for two situations.
- **A `SAVEPOINT` before each write**, to read after the error: exact in every case, for a gap that a simultaneous
  request alone can show.
- **One code with a parameter**: the web application would have to choose between two sentences by itself.
- **A filter on the archived categories**: a parameter, and two lists to keep up to date in the web application.
- **Ignoring the lines of voided operations**: more flexible, but an old operation would change its meaning.
- **Refusing to change an archived category**: three steps to free its name.
- **A class for the aggregate**, like `Money`: conversions for the database and the audit log, for no more safety.

## Consequences

- The accounts take the same model: `nameSchema`, two codes for a name, the same order of the checks.
- From lot 6, writing a line locks its category with `FOR SHARE`, or `K2` does not hold.
- Each repository names the index that it translates: renaming the index breaks a test, not the build.
