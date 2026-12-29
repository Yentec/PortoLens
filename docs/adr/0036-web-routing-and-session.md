# 0036. Web application: routing, session and forms

- Status: Accepted, style sheet replaced by [0042](0042-design-system.md), return to the page asked for
  and fields inside of a property added by [0043](0043-ledger-screens.md)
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

Tried as well: **a form action of React 19 empties the fields after each attempt, even a refused one**. The
user would type their address again after each wrong password.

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
- The pages for visitors without a session, such as `/sign-in`, are children of another route, which sends
  whoever has one to their home page. When the API does not answer, they open all the same.
- **A 401 `UNAUTHENTICATED`, from any call, empties the cache and opens `/sign-in`**: the data of a user
  never stays for the next one. Components do not handle it themselves.
- **Any other failure signs nobody out**: during an outage, the page says so and offers to try again.
- These routes are a convenience, not a protection: only the API protects the data (0034).
- The page that the user asked for is not opened again after they sign in. When it is, only a path of the
  application may be accepted: otherwise a link could send the user to another site.

- After a sign-in or a sign-out, the cache is emptied too (`useChangeSession`). A sign-out that the API
  could not do is shown as such: the user must not leave the computer believing it is done.

### Forms

- **`ApiForm`** (`src/forms`) sends its fields to the API with `useApiPost`, whether the request acts in a
  workspace or not: outside of one, the API ignores the idempotency key (0023).
- **The contract of the request checks the fields first.** What it refuses is not sent, and is shown in the
  same way as what the API refuses (`VALIDATION_FAILED`): one text per field, which says what is
  expected, and the focus on the first field to correct. The browser does not check anything itself: it
  would answer in its own language.
- A field has the name of the property that it fills.
- **What was typed stays after a refusal.** Nothing of it is kept once the page is left.
- A password is typed once, and shown on demand.

### Links of the emails

- The page opened by a link reads its token, then **removes it from the address at once**, replacing the
  entry of the tab (`useEmailedToken`): it is not on the screen, nor behind the "back" button. It stays in
  the memory of the page only, so the link must be opened again after a reload. The history of the browser
  may still list the link that was opened: this is why links are short-lived, and why the one of a sign-up
  does nothing without the password (0033).
- These pages work with or without a session: the link may be opened where someone else is signed in,
  whose data is then forgotten.
- After a sign-up, the page says that an email was sent, whether the address has an account or not (0033).
  After a forgotten password, it says that one was sent **if** the address has an account: the API sends
  nothing to the others, and does not tell.
- `/forgot-password` opens with a session too: a link that is too old leads there, wherever it was opened,
  and so may someone who is still signed in but no longer knows their password.
- **After a new password, the page says so and leads to the sign-in page**, instead of opening it at once: where
  someone else is signed in, that page would open their home page, without a word about the password.

### Workspace

- **`/` shows nothing itself**: it leads to the workspace of the user, or to `/workspaces/new` when they have
  none (0035). The identifier of the workspace is in the address of its pages, as in the API.
- After a creation, `/me` is read again and `/` chooses the page. **A 409 `WORKSPACE_ALREADY_EXISTS` does the
  same**: the workspace was created in another tab, or by a first attempt whose answer was lost.
- The time zone of the browser is chosen from the start, in a list where it can be changed;
  `Europe/Paris` when the browser does not know it (0005).
- What the address holds is checked before it becomes a part of the path of a call: `../me` would call
  another route. A workspace that does not exist and one of someone else are both "page not found".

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
- **`react-hook-form`**: a dependency for forms of one to three fields, already checked by our contracts.
- **One text per kind of mistake**: more to translate, to say the same thing as what is expected.
- **Keeping the token in the state of the history entry**: it would survive a reload, but also be written
  to the disk with the tabs to restore.
- **Handling the 401 in each page**: one omission is enough to leave data on the screen.
- **Signing the user out after any failure of `/me`**: an outage would send everyone to the sign-in page,
  which does not work either.

## Consequences

- The server that hosts the web application answers `index.html` to every path that is not a file,
  except `/api` (lot 12).
- A session that ends is noticed at the next call to the API, not before.
- A new page is a route in `router.tsx`: under `signedInRoute` when it needs a session, under
  `signedOutRoute` when it makes no sense with one.
