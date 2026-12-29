# 0039. Amounts and dates in the contracts

- Status: Accepted, earliest date added by [0041](0041-accounts.md)
- Date: 2026-12-29

## Context

0005 wants decimal strings for the amounts and `YYYY-MM-DD` for the business dates. The contracts have no
schema for either yet, and the domain types alone leave three gaps. Checked with Zod 4 and PostgreSQL 18:

- `Money.of('12.300')` is 12.30, because the database writes `12.3000`. **Someone who types `12,300` for twelve
  thousand three hundred would save 12.30**, without any error;
- `Money` has no upper limit, while `NUMERIC(19,4)` fails from 10^15: a 500 for a mistake of the client;
- `z.iso.date()` accepts the year 0, which `CalendarDate` refuses.

## Decision

Three schemas in `@portolens/contracts`. They check strings and return them unchanged: the controller calls
`Money.of` and `CalendarDate.parse`.

- **`amountSchema`, for the requests**: an optional minus sign, at most 12 digits, then one or two decimals if
  any. No plus sign, separator nor leading zero: the web application turns what the user types into this form.
  - **A third decimal is refused, even a zero.**
  - **The limit is 999,999,999,999.99, either side of zero (`M5`)**, a thousand times below the one of the
    database: the amounts that we compute from others, such as an adjustment, fit too.
  - No currency: the one of the account applies. The number of decimals is the one of EUR (`M4`).
- **`moneySchema`, for the answers**: `{ amount, currency }`, exactly as `Money` writes it (`5.00`, not `5`). An
  answer that was not made by `Money` is an error in the web application. No limit: a balance is a sum.
- **`calendarDateSchema`, for both**: what `CalendarDate.parse` accepts.

| Refusal                                                 | Status | Code                                       |
| ------------------------------------------------------- | ------ | ------------------------------------------ |
| Not an amount, too many decimals, too large; not a date | 400    | `VALIDATION_FAILED`, with the field        |
| A rule that needs data, such as a date in the future    | 422    | The one of the rule                        |
| What only the domain sees, such as a computed amount    | 422    | `MONEY_SCALE_EXCEEDED` and the other codes |

## Alternatives considered

- **`Money.of` as the only check of a request**: one definition, but it accepts `12.300` and has no limit. A
  property test checks instead that `Money` reads whatever `amountSchema` accepts.
- **Making `Money.of` stricter**: it could no longer read the database.
- **A limit in `Money`**: a sum of valid amounts would fail.
- **422 for too many decimals**: the user would learn it from the API only, without the field to correct.
- **Schemas that return `Money` and `CalendarDate`**: the web application would have to turn them back into
  strings to send them.
- **`z.iso.date()`**: a second definition of a date, which differs on the year 0.

## Consequences

- With a second currency, the number of decimals depends on the account: `amountSchema` will have to receive the
  currency, or leave this check to the domain.
- A half-typed year (`0026-01-01`) is a valid date: the earliest date is a business rule, to be defined with the
  accounts.
