# 0036. Web application: routing and session

- Status: Accepted
- Date: 2026-12-28

## Context

The web application has one screen and no notion of who uses it. The pages of lot 4 need URLs, the
links of the emails open two of them (0031), and most pages make sense only with a session (0034).

Tried with React 19.3, Vite 8.4 and TypeScript 6.0:

|                                    | TanStack Router 1.171 | React Router 8.5 |
| ---------------------------------- | --------------------- | ---------------- |
| Link to a page that does not exist | does not compile      | compiles         |
| Parameters of the URL              | typed                 | strings to check |
| Added to the bundle, compressed    | 25 kB                 | 29 kB            |

On 2026-05-11, two versions of TanStack Router with malicious code (1.169.5 and 1.169.8) stayed on npm
for a few hours (GHSA-g7cv-rxg3-hmpx).

## Decision

### Routing

- **TanStack Router**, with the routes declared in `apps/web/src/router.tsx`: no generated file.
- We install a version that is at least one week old, as Dependabot does.
- The router and the cache of TanStack Query are created together, outside of React (`createApp`).

### Session

- **`GET /api/v1/me` tells who is signed in** (0034): the session cookie cannot be read by scripts. The
  pages that need a session are children of one route, which waits for this answer and gives it to them.
- **A 401 `UNAUTHENTICATED`, from any call, empties the cache and opens `/sign-in`**: the data of a user
  never stays for the next one. Components do not handle it themselves.
- **Any other failure signs nobody out**: during an outage, the page says so and offers to try again.
- These routes are a convenience, not a protection: only the API protects the data (0034).
- The page that the user asked for is not opened again after they sign in. When it is, only a path of the
  application may be accepted: otherwise a link could send the user to another site.

### Pages

- Each page is wrapped in `Page`: it sets the title of the tab and moves the focus to the heading, since
  neither the browser nor screen readers notice the change of page.
- One small style sheet without a dependency, until a design system is chosen, in its own ADR.

### Answers without a body

- Their contract is `emptyResponseSchema` (this completes 0027). `apiFetch` tells an empty body, which it
  accepts, from a text that is not JSON: a server set up wrongly may answer 200 with a page to any call.

## Alternatives considered

- **React Router**: more widely used, and the advisories read on version 8 concern server features
  only. A broken link would be found by the user, not by the compiler.
- **Routes generated from files**: one more build step and a generated file, for about ten pages.
- **Handling the 401 in each page**: one omission is enough to leave data on the screen.
- **Signing the user out after any failure of `/me`**: an outage would send everyone to the sign-in page,
  which does not work either.

## Consequences

- The server that hosts the web application answers `index.html` to every path that is not a file,
  except `/api` (lot 12).
- A session that ends is noticed at the next call to the API, not before.
- A new page is a route in `router.tsx`: under `signedInRoute` when it needs a session.
