# 0019. Problem Details format

- Status: Accepted, conflicts (409) added by [0035](0035-workspace-creation.md)
- Date: 2026-12-13

## Context

0011 and 0012 decide that errors are Problem Details (RFC 9457) with a stable `code`, and 0014 that
the API never returns display text. They do not say which members the body has, how the API tells a
business rule from a bug, or what happens to the errors raised by NestJS and Express themselves
(unknown route, unreadable body), which have their own format by default.

## Decision

### Body

Every error under `/api` is answered as `application/problem+json`, described by
`problemDetailsSchema` in `packages/contracts`:

```json
{
  "type": "about:blank",
  "title": "Unprocessable Entity",
  "status": 422,
  "code": "MONEY_SCALE_EXCEEDED",
  "params": { "scale": 2 }
}
```

- `type` is always `about:blank`; `title` is then the standard phrase of the HTTP status (RFC 9457
  §4.2.1). It is never shown to the user.
- `code` identifies the error. `params` holds the interpolation values of the translated message;
  it is always present, possibly empty (0012).
- No `detail` (it would be display text) and no `instance`.

### Codes

- A code joins `ERROR_CODES` (`packages/contracts`) in the same commit as the code that raises it,
  with its translations. The list never announces future codes.

### Mapping

| Thrown                                             | Status | Code                     |
| -------------------------------------------------- | ------ | ------------------------ |
| `DomainError` whose code is in `ERROR_CODES`       | 422    | its own                  |
| Invalid JSON, invalid percent-encoding in the path | 400    | `MALFORMED_REQUEST`      |
| Unknown route                                      | 404    | `NOT_FOUND`              |
| JSON body above 100 kB                             | 413    | `PAYLOAD_TOO_LARGE`      |
| Unsupported charset or content encoding            | 415    | `UNSUPPORTED_MEDIA_TYPE` |
| Anything else, other `HttpException`s included     | 500    | `INTERNAL_ERROR`         |

- `DomainError` is the base class of every business rule error. It lives in `packages/primitives`,
  the only package a domain may import (0011); `PrimitiveError` extends it.
- **Unknown means bug.** A `DomainError` whose code is not listed, or an `HttpException` without an
  entry in the mapping, answers 500 and is logged. An oversight shows up in tests instead of
  reaching the web app as a code it cannot translate.
- The body never contains the message of the exception, **and neither does the log** (0013). The log
  contains the class of the error, its technical codes (`P2010`, SQLSTATE `23505`) and its stack
  frames. Libraries copy the rejected value into their messages (verified): Prisma prints the whole
  `data` of an invalid query, PostgreSQL the malformed value, `JSON.parse` the text around the
  error, decimal.js the amount. `error.stack` starts with the message, so it is not logged as is.

### Request bodies

- Only JSON is read, up to 100 kB. URL-encoded bodies, which NestJS parses by default, are ignored:
  a cross-site HTML form can send them without a CORS preflight.

## Alternatives considered

- **One `type` URI per code**: each URI should lead to a page describing the problem. `code` gives
  the same information to our only client.
- **Recognising business errors by their `code` property**: Node.js and Prisma errors have one too,
  so an internal error could be answered as a business rule.
- **Hiding the messages of known libraries only**: the next dependency would leak until someone
  noticed.
- **Keeping the status of an unmapped `HttpException`**: the response would need a vague generic
  code, and nobody would notice the missing one.

## Consequences

- Guards and the rate limiter, which throw `HttpException`s, must add their entry to the mapping
  (`apps/api/src/modules/platform/http/problem.ts`).
- `code` is a closed list in the contract: a web app older than the API rejects a response with a
  new code and shows a generic error.
- Adding a member (a request identifier, validation errors) does not break the web app (0018).
- Diagnosing a 500 starts from its class, codes and location; the message is only visible by
  reproducing the error (a test, a debugger).
- Code that logs an error goes through `describeError`
  (`apps/api/src/modules/platform/application/describe-error.ts`).
