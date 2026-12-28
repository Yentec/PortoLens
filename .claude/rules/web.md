---
paths:
  - 'apps/web/**'
---

# Web app rules (ADR 0012, 0014, 0027, 0036)

- Server state goes through TanStack Query; API calls use relative URLs (`/api/…`), never an
  absolute origin. Business rules are never re-implemented in the frontend (UX validation only).
- API client (ADR 0027): never call `fetch` directly (ESLint), use `apiFetch(schema, path, { signal })`
  to read and the hook `useApiPost(schema, path)` to `POST` (`src/api`), with a schema of
  `@portolens/contracts`. The hook owns the idempotency key: never create one elsewhere. Show a
  failure with `errorMessage(error, t)`, never with `error.message`; in tests, `problemResponse`
  builds an error of the API. An answer without a body (202, 204) has `emptyResponseSchema`.
- Pages (ADR 0036): one route each in `src/router.tsx`, under `signedInRoute` when the page needs a
  session (it then reads `me` with `getRouteApi('/signed-in').useRouteContext()`), under
  `signedOutRoute` when it makes no sense with one. A page renders
  `<Page title={…}>` and never imports the router (circular import): it uses `Link` and `getRouteApi`.
  Its `loader` checks what the address holds before calling the API with it (`loadWorkspace`).
- Session (ADR 0036): never handle a 401 in a component. `createApp` empties the cache and opens
  `/sign-in` for every call.
- Forms (ADR 0036): `<ApiForm request={schema} answer={schema} path=… added={…}>` with `TextField`,
  `SelectField` and `PasswordField` (`src/forms`), each named after a property of the request. Never a form `action`:
  React empties the fields after it, even when the API has refused them.
- After a request that opens or closes a session, call `useChangeSession`: it empties the cache,
  then opens a page, or stays on the current one without an argument.
- A page opened by an email (`EMAIL_LINK_PATHS`) reads its token with `useEmailedToken`, never from the
  address itself, and works with or without a session.
- Every visible text is an i18next key present in both `en.json` and `fr.json`; keys are type-checked.
- Business dates are `YYYY-MM-DD` strings formatted without a local `Date`; numbers and currencies
  are formatted with `Intl`.
- Tests: Testing Library queries by role and accessible name; `renderApp(path)` opens the whole
  application, `mockApi({ 'GET /api/v1/me': () => … })` answers its calls, `heading`,
  `type`, `press`… (`test/screen.ts`) do what a user does.
- Organise code by feature under `src/features/<feature>/`.

## Pitfalls met in lot 3

- `tsconfig.base.json` sets `erasableSyntaxOnly`: no parameter properties, enums or namespaces in
  the web app and the packages (only the API turns it off, for NestJS injection).
- The error of `JSON.parse` quotes the text it read: never keep it as the `cause` of an error.
- TanStack Query calls a mutation function again for each attempt: anything created inside it (an
  idempotency key) changes between attempts.
- Browsers offer `crypto.randomUUID` only over HTTPS or on `localhost`: opening the development
  server by its IP address breaks every `POST`.
