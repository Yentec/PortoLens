---
paths:
  - 'apps/web/**'
---

# Web app rules (ADR 0012, 0014)

- Server state goes through TanStack Query; API calls use relative URLs (`/api/…`), never an
  absolute origin. Business rules are never re-implemented in the frontend (UX validation only).
- API client (ADR 0027): never call `fetch` directly (ESLint), use `apiFetch(schema, path, { signal })`
  to read and the hook `useApiPost(schema, path)` to `POST` (`src/api`), with a schema of
  `@portolens/contracts`. The hook owns the idempotency key: never create one elsewhere. Show a
  failure with `errorMessage(error, t)`, never with `error.message`; in tests, `problemResponse`
  builds an error of the API.
- Every visible text is an i18next key present in both `en.json` and `fr.json`; keys are type-checked.
- Business dates are `YYYY-MM-DD` strings formatted without a local `Date`; numbers and currencies
  are formatted with `Intl`.
- Tests: Testing Library queries by role and accessible name; `renderWithProviders` for components
  using queries; mock `fetch` per test with `vi.spyOn`.
- Organise code by feature under `src/features/<feature>/`.

## Pitfalls met in lot 3

- `tsconfig.base.json` sets `erasableSyntaxOnly`: no parameter properties, enums or namespaces in
  the web app and the packages (only the API turns it off, for NestJS injection).
- The error of `JSON.parse` quotes the text it read: never keep it as the `cause` of an error.
- TanStack Query calls a mutation function again for each attempt: anything created inside it (an
  idempotency key) changes between attempts.
- Browsers offer `crypto.randomUUID` only over HTTPS or on `localhost`: opening the development
  server by its IP address breaks every `POST`.
