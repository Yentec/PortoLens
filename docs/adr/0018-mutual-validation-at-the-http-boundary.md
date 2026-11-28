# 0018. Mutual validation at the HTTP boundary

- Status: Accepted
- Date: 2026-11-28

## Context

0012 shares Zod schemas between the API and the web app in `packages/contracts`, and 0011 makes
the API validate request shapes with them. It does not say whether the web app checks API
responses. A TypeScript type alone is erased at runtime: if the API changed a response shape (bug,
partial deployment, proxy error page), the web app would read `undefined` and fail far from the
cause, or display wrong figures.

## Decision

- **The API and the web app never trust each other**: each side validates the data it receives
  with the schemas of `packages/contracts`.
  - The API validates every request (body, parameters, query) before a controller uses it (0011,
    0012).
  - The web app validates every API response with its contract schema (`schema.parse(json)` in
    the fetch function) before any component uses it. An invalid response is an error, handled
    like a failed request.
- **Tolerant client, strict server**: response schemas drop unknown properties (`z.object`), so
  the API can add a field without breaking a web app that does not know it yet. API tests check
  responses against the strict version of the schema (`.strict()`), so the API never sends a field
  the contract does not declare (0015).
- Response validation checks shape only. Business rules stay in the domain (0011); the web app
  never re-implements them.

## Alternatives considered

- **Types only on the web side**: no runtime cost, but a shape change goes unnoticed until it
  breaks a screen, possibly showing wrong amounts.
- **Strict response schemas on the web side**: every new response field would require a
  synchronised deployment of the web app.

## Consequences

- Zod ships in the web bundle: +18.5 kB gzip (96.4 → 114.9 kB) measured with the first contract.
  Most of it is the fixed cost of Zod's classic API, which does not tree-shake; each new schema
  adds little. If the size becomes a concern, `zod/mini` (tree-shakable) is the way out.
- Removing or renaming a response field is a breaking change: it needs a new API version or a
  coordinated deployment. Adding a field is not.
- The typed fetch client (lot 3) parses every response with its schema; Problem Details bodies
  get their own schema.
