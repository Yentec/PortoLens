# 0027. API client of the web application

- Status: Accepted
- Date: 2026-12-21

## Context

0012 plans a typed `fetch` client that handles Problem Details, and 0018 makes it check every answer.
Still open: how the client reports a failure, and when a read is tried again.

Checked with TanStack Query 5.108 and Vite 8.4:

- `retry: 1` also repeats a request answered with a 404;
- when the API is stopped, the Vite proxy answers 502 in `text/plain`: an error is not always a
  Problem Details body.

## Decision

- **`apiFetch(schema, path)`** (`apps/web/src/api`) is the only caller of `fetch`. It returns the
  answer checked by its contract, or rejects with one of three errors:

  | Error                     | When                                                             | Message                         |
  | ------------------------- | ---------------------------------------------------------------- | ------------------------------- |
  | `ApiError`                | Problem Details body (0019)                                      | `errors.<CODE>`                 |
  | `ApiUnreachableError`     | The network failed, or a 5xx that the API did not write          | `connection.unreachable`        |
  | `UnexpectedResponseError` | Any other answer outside of its contract, unknown codes included | `connection.unexpectedResponse` |

- A cancelled call rejects with the reason of its signal: it is not a failure.
- These errors never copy the body, nor the error of `JSON.parse`, which quotes it: they end up in the
  console, and the body holds amounts and labels.
- `errorMessage(error, t)` gives the text to show. Any other error is a bug of the web application,
  shown as `INTERNAL_ERROR` without its own text.
- **Reads are tried again once**, only after `ApiUnreachableError` or a 5xx.
- The schema is typed by its `parse` method: the web application does not depend on Zod itself.

## Alternatives considered

- **A single error class with a `kind`**: components would test strings instead of classes, and
  `code` or `requestId` would be optional everywhere.
- **Accepting unknown error codes**: there is no text to show for them. The page is older than the
  API, and reloading it is the right advice.
- **A client library** (`ky`, `openapi-fetch`): a dependency for about fifty lines, which would not
  check answers against our contracts.

## Consequences

- `ApiUnreachableError` does not say whether the API received the request: a write that is sent again
  needs its idempotency key (0023).
- There is no timeout besides the one of the browser.
- `If-Match` and answers without a body (204) are added with the first routes that need them.
