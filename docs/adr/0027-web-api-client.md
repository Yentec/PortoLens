# 0027. API client of the web application

- Status: Accepted, answers without a body added by [0036](0036-web-routing-and-session.md), `PUT` and versions
  by [0043](0043-ledger-screens.md)
- Date: 2026-12-21

## Context

0012 plans a typed `fetch` client that handles Problem Details, and 0018 makes it check every answer.
Still open: how the client reports a failure, when a read is tried again, and who creates the
idempotency key (0023).

Checked with TanStack Query 5.108 and Vite 8.4:

- `retry: 1` also repeats a request answered with a 404;
- it calls the function of a mutation again for each attempt: a key created there would change each
  time, and the API would create a duplicate;
- when the API is stopped, the Vite proxy answers 502 in `text/plain`: an error is not always a
  Problem Details body.

## Decision

- **`apiFetch(schema, path)`** (`apps/web/src/api`) is the only caller of `fetch` (ESLint rule). It
  returns the answer checked by its contract, or rejects with one of three errors:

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
- **`useApiPost(schema, path)`** sends every `POST`. The key follows the content: the same content keeps
  its key until the API accepts it, whether it is sent again automatically or by the user. Another
  content, or the same one after a success, takes a new key. A double click sends one request, whose
  answer both clicks receive.
- **A `POST` is sent again once**, only after `ApiUnreachableError`. `apiFetch` does not compile a `POST`
  without a key.
- The schema is typed by its `parse` method: the web application does not depend on Zod itself.

## Alternatives considered

- **A single error class with a `kind`**: components would test strings instead of classes, and
  `code` or `requestId` would be optional everywhere.
- **Accepting unknown error codes**: there is no text to show for them. The page is older than the
  API, and reloading it is the right advice.
- **One key per opened form**: sending a corrected content under the same key answers 422
  `IDEMPOTENCY_KEY_REUSED` when the first request had been accepted.
- **A client library** (`ky`, `openapi-fetch`): a dependency for about fifty lines, which would not
  check answers against our contracts.

## Consequences

- `ApiUnreachableError` does not say whether the API received the request: a write that is sent again
  needs its idempotency key (0023).
- The key lives in the component. If a request is lost and the user closes the form, then enters the
  same content again, it is a new operation: the list shows whether the first one was accepted.
- Browsers only offer `crypto.randomUUID` over HTTPS or on `localhost`: opening the development server
  from a phone by its IP address makes every `POST` fail.
- There is no timeout besides the one of the browser.
- `If-Match` and answers without a body (204) are added with the first routes that need them.
