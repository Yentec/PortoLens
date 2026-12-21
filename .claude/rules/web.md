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
