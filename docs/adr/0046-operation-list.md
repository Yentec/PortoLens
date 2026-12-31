# 0046. Operation list

- Status: Accepted
- Date: 2026-12-30

## Context

0012 wants one list for the operations of every type, page by page, sorted by date then by identifier, with filters. It
remains to say what an item is, how the pages follow each other, and what each filter keeps.

Checked on PostgreSQL 18, with 21,000 operations in each of two workspaces and Row-Level Security on:

- **The order of 0012 can put an opening above an operation of its day.** An operation keeps its identifier when it is
  moved to an account that was created after it. A balance that follows this order would start before the opening.
- **An order with an expression in it does not use the index by itself**: a page in the middle of the list read 10,205
  entries to give 50. With `date <= …` as well, which says nothing more, the index serves.
- **A search that prepares each word again for each operation is slow on purpose-made texts**: 2.6 s for 50 words of
  one letter. Prepared once, with the text of the operation prepared once too, they take 0.17 s.

| Read                                            | Duration |
| ----------------------------------------------- | -------- |
| First page of 50                                | 1.2 ms   |
| Page in the middle                              | 1.4 ms   |
| One category, first page                        | 8 ms     |
| Account of 17,000 operations, with its balances | 41 ms    |
| Search that finds a page                        | 3 ms     |
| Search that finds nothing, two words            | 81 ms    |
| The same, fifty words                           | 170 ms   |
| The 50 operations themselves                    | 6 ms     |

No index is missing.

## Decision

`GET /api/v1/workspaces/:workspaceId/operations`: 200 and `{ items, nextCursor }`.

- **The list lives in `ledger`**, not in `reporting`: it gives the operations as they are, to correct them.
- An item is the answer of `GET /operations/:operationId` (0045), lines and version included, with `balanceAfter` in
  addition: the web application corrects an operation of the list without another request.

### Order and pages

- **The most recent day first; in a day, the openings after the other operations; then the highest identifier first**,
  which is the last recorded. This amends 0012.
- `limit` goes from 1 to 100, 50 by default. There is no total: it would read the whole list for each page.
- **`nextCursor` is the place of the last item**, null at the end of the list. A place stays right when an operation is
  added, corrected or voided in the meantime.
- The cursor is opaque: the client sends it back with the same filters. It is not signed, since it only names a place
  and opens no other data (0009). One that the API cannot have written answers 400 `VALIDATION_FAILED`.
- **Two reads for a page**: SQL gives the places, then Prisma reads these operations as `GET /operations/:operationId`
  does. An operation that changes between the two may show its new content at its former place, until the next request.

### Filters

All are optional, and they add up.

| Filter       | Keeps                                                                        |
| ------------ | ---------------------------------------------------------------------------- |
| `accountId`  | the operations of this account                                               |
| `categoryId` | the operations with at least one line in this category, with all their lines |
| `from`, `to` | the days of the period, both included; 400 when it ends before it begins     |
| `search`     | the operations that have all the words of a text                             |
| `voided`     | with `true`, the voided operations too, at their place among the others      |

- **An unknown account or category gives an empty list**, not a 404: a filter names no resource (0011).
- An opening is an item like the others, with or without `accountId`: it is a part of the balances.
- The filter by type waits for the transfers (lot 7): with transactions and openings only, it has no use.

### Search

- **All the words, in any order, anywhere in the label or the note**, one in each or in the middle of a word
  too: `march epi` finds "Épicerie du marché". 100 characters at most; without a word, it filters nothing.
- **Neither case nor accents count**, nor the shape of an apostrophe, and `œ` and `æ` are `oe` and `ae`. PostgreSQL
  applies the same expression to both sides, so they cannot drift apart. `%` and `_` have no special meaning.
- The notes of the lines wait until a page shows them: an operation found for no visible reason looks like a bug.
- An opening has no text: a search never finds it.

### Balance after each operation

- **`balanceAfter` is the balance of the account once the operation is counted**, in the order of the list. The most
  recent one that is not voided has the balance of the account.
- **It is always there, and null when it has no meaning**: in a list without `accountId`, and for a voided operation.
- **It adds up the whole account, before the other filters and the cursor**: hiding an operation changes no balance.

## Alternatives considered

- **Page numbers** (`OFFSET`): an operation added at the top moves the others, which repeats one of them on the next
  page, and the last pages read the whole list.
- **One query for a whole page**: an exact picture, but a second way to read a transaction, to keep the same as the
  first.
- **`voided=true` to see only the voided operations**: they would lose their place in the history, which is what
  explains them.
- **The whole text as it was typed**, instead of its words: `epicerie marche` would not find "Épicerie du marché".
- **`unaccent` and `pg_trgm`**: extensions to install in every database, for a search that a table of 21,000
  operations does not need.
- **A balance stored with each entry**: an operation added in the past would rewrite all the next ones (0004).
- **The balances computed by the web application**: it only knows the pages that it has read.
- **A 404 for an unknown account or category**: one more read for each request, for a mistake that the web application
  cannot make.

## Consequences

- A transfer has two entries, so two dates (0007). In lot 7, the list has to choose one of them, or it would show it
  twice.
- A client that changes a filter starts again without a cursor.
- **The searched text is in the URL.** The API writes only the template of the route in its log (0020), but a proxy
  would write the whole address: its log has to leave the query out in lot 12.
- Both the search and the balances read the whole workspace or account. They stay under 0.2 s for ten years of
  operations. Beyond that, a stored form of the text and an index are the next step.
