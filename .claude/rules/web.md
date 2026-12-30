---
paths:
  - 'apps/web/**'
---

# Web app rules (ADR 0012, 0014, 0027, 0036, 0042, 0043, 0044, 0047, 0048)

- Server state goes through TanStack Query; API calls use relative URLs (`/api/…`), never an
  absolute origin. Business rules are never re-implemented in the frontend (UX validation only).
- API client (ADR 0027): never call `fetch` directly (ESLint), use `apiFetch(schema, path, { signal })`
  to read and the hook `useApiPost(schema, path)` to `POST` (`src/api`), with a schema of
  `@portolens/contracts`. To change an entity, `useApiPut(schema, path, version)`, or the third argument of
  `useApiPost` for a command, with the version that is on the screen (ADR 0043). These hooks read the
  workspace again before the write counts as done: a page never does it. The hook owns the idempotency key:
  never create one elsewhere. Show a failure with `errorMessage(error, t)`, never with `error.message`;
  in tests, `problemResponse` builds an error of the API. An answer without a body (202, 204) has `emptyResponseSchema`.
- Pages (ADR 0036): one route each in `src/router.tsx`, under `signedInRoute` when the page needs a
  session (it then reads `me` with `getRouteApi('/signed-in').useRouteContext()`), under
  `signedOutRoute` when it makes no sense with one. A page renders
  `<Page title={…}>` and never imports the router (circular import): it uses `Link` and `getRouteApi`.
  A page of a workspace is under `workspaceRoute`, whose `beforeLoad` has checked the identifier and loaded
  the workspace (ADR 0043). Its `loader` fills the cache of TanStack Query and returns nothing (the router
  would keep a copy after a sign-out); the page reads it with `useSuspenseQuery`.
- Session (ADR 0036): never handle a 401 in a component. `createApp` empties the cache and opens
  `/sign-in` for every call. That page remembers the one that was asked for, in the state of the history
  entry (ADR 0043), never in a parameter of the address.
- Forms (ADR 0036): `<ApiForm request={schema} answer={schema} path=… added={…}>` with `TextField`, `SelectField`,
  `ComboboxField`, `DateField`, `PasswordField` and `AmountField` (`src/forms`), each named after a property of the
  request (`opening.date` for one inside of another). `AmountField` sends what `readAmount` understood, `DateField`
  what `readDate` did, and nothing otherwise. In a list of the request, `lines.0.amount`. A `Checkbox` with a `name`
  sends `true` or `false`. Never a form `action`: React empties the fields after it, even when the API has refused
  them.
- Changes (ADR 0043): `<ApiForm version={…} currentState={…}>` sends a `PUT`, and shows the current state after a 412:
  give it the live version, it sends the one that the user has seen. A short form is in a `<Dialog>`, rendered only
  while it is open; a long one in a `<FormDialog>`, which asks before it loses what was typed (ADR 0048).
  `ConfirmDialog` asks before what cannot be undone, and shows why it failed (`problem`). `LineButton` makes a button
  of a whole line of a list: the line is `relative`, as are its other buttons. `useOutcome` says what was done, for
  three seconds: never a problem, which has an `Alert`. When a success removes the component that sent it, use
  `mutateAsync(…).then(…)`: the callbacks of `mutate` are not called.
- After a request that opens or closes a session, call `useChangeSession`: it empties the cache,
  then opens a page, or stays on the current one without an argument.
- A page opened by an email (`EMAIL_LINK_PATHS`) reads its token with `useEmailedToken`, never from the
  address itself, and works with or without a session.
- Styles (ADR 0042, 0044): Tailwind classes, with the colours of `src/styles.css` only (`text-muted-foreground`, never
  `text-gray-500`, which gives no style and no error). Never `dark:`: each colour has its two versions there.
  Never write a `style` attribute in HTML nor add a `<style>`: the CSP will refuse them.
- Components (ADR 0044): what several pages share is in `src/ui`, copied from shadcn/ui (Base UI version) with its
  first use, then adapted: no `className` prop, no `cn`, no `dark:`, texts from i18next. Never a bare `<button>`,
  `<select>`, `<input>` nor `role="alert"` in a page. `Button`: `primary` for what the page is for (once at most) and
  for `submit`, `secondary` otherwise, `ghost` on the lines of a list; `isPending` during its request. The buttons of
  a dialog are in `DialogActions`, "Cancel" first. `Card` frames a part of a page; `<Page action={…}>` is the button
  beside the heading. Actions on something are in an `ActionMenu`, never a row of buttons; its items leave the page
  when it closes, so the request belongs to the component around it. An icon without a text needs a name. A colour is
  never the only sign of something. A longer text under the mouse is an `InfoBadge`, never a tooltip nor a `title`: a
  finger cannot hover. A field that searches is a `SearchInput`.
- Frames (ADR 0044): `RootLayout` is the card of the pages outside of a workspace, `WorkspaceLayout` the menu; a new
  page of a workspace joins its `PAGES`, with an icon. What is common to both is in `Settings`. The class `sidebar`
  makes a region dark in the Yentec theme. `#root` is isolated: whatever `z-index` a page has, the
  dialogs are above. Only the bar at the bottom of a phone has one (see the pitfalls).
- Lists and dates (ADR 0044): `Select` and `DatePicker` (`src/ui`), never `<select>` nor `<input type="date">`, whose
  list and calendar cannot take our look. A date is typed too (ADR 0047): `type` in a test, or `press('Choose a date')`
  for the calendar. The label of a list is tied with `htmlFor`, never around it.
- List with a search (ADR 0047): `Combobox` for a choice among many, `Select` for a few values, `SegmentedChoice` for
  two or three that stay in sight. Options with a `group` are under its title. Its options are the same array from one
  render to the next. In a test, `type` then `typeKey('Enter')`.
- Filters of a page (ADR 0048): in its address (`validateSearch`), except a searched text, and never in `loaderDeps`.
  `Select`, `Combobox` and `DatePicker` take a `value` and `onChange` there, instead of a `name`. A list read page by
  page is an `infiniteQueryOptions`, with `keepPreviousData`.
- Operations (ADR 0048): a page that shows some of them uses `AddOperation` and `OperationResults`
  (`features/operations`), which bring the dialogs, the messages and the pages of the list. Its loader reads the
  accounts, the categories and the first page. A route whose parameter names what the page is about has `remountDeps`:
  a dialog would otherwise stay open on another account.
- Themes (ADR 0044): `AppearanceSwitcher` changes `data-theme` and `data-mode` on `<html>`. A new colour is added to
  every theme, and its contrasts to `src/styles.spec.ts`.
- Accessibility (ADR 0042): a new page joins `PAGES` in `src/accessibility.spec.tsx`. A state that changes much
  of a page (a dialog, a refused form) is checked with `accessibilityProblems()` (`src/test`). Look
  at a new component in a browser, in both themes, light and dark: jsdom draws nothing.
- Every visible text is an i18next key present in both `en.json` and `fr.json`; keys are type-checked.
- Amounts are written with `formatMoney` (`src/i18n`), never through a `number`. Money that comes in or goes out has
  its sign (`formatMovement`), then `text-income` or `text-expense`: never `text-destructive`, which is for problems.
- Business dates are `YYYY-MM-DD` strings, written with `formatDate` (`src/i18n`), without a local `Date`. "Today" is
  `useToday()` (`features/workspace`), in the time zone of the workspace: the dialog or the panel that opens calls it,
  not its page, since a tab stays open for days. Numbers and currencies are formatted with `Intl`.
- Tests: Testing Library queries by role and accessible name; `renderApp(path)` opens the whole application,
  `mockApi({ 'GET /api/v1/me': () => … })` answers its calls, `ledger` (`test/ledger.ts`) holds those of the pages of
  a workspace, `heading`, `type`, `choose` (an option of a list), `chooseAction` (of a menu), `outcome` (waits for a
  message), `pressOutside`, `press`… (`test/screen.ts`) do what a user does.
- Organise code by feature under `src/features/<feature>/`.

## Pitfalls

- `tsconfig.base.json` sets `erasableSyntaxOnly`: no parameter properties, enums or namespaces in
  the web app and the packages (only the API turns it off, for NestJS injection).
- The error of `JSON.parse` quotes the text it read: never keep it as the `cause` of an error.
- TanStack Query calls a mutation function again for each attempt: anything created inside it (an
  idempotency key) changes between attempts.
- Browsers offer `crypto.randomUUID` only over HTTPS or on `localhost`: opening the development
  server by its IP address breaks every `POST`.
- TanStack Query gives the new options of a component to its request in progress. When the path of a command
  depends on what the page reads (`/archive`, `/unarchive`), give the component a `key` that changes with it
  (`AccountActions`), or a lost request sent again does the opposite.
- What opens inside a dialog must be `modal`: otherwise a press outside closes the dialog with it, and
  what was typed is lost.
- Base UI moves the focus into a dialog a moment after it opens: a test waits for it (`waitFor`). Behind an open
  dialog, the page is hidden from `getByRole`, as it is from a screen reader (`hidden: true` to look there).
- A `relative` element is drawn over a `fixed` one that comes before it in the page, and takes its presses: the bar at
  the bottom of a phone has a `z-10` for that. jsdom does not show it.
- jsdom selects no text by itself: what a press or a key leaves selected in a field is only seen in a real browser.
- Vitest empties the style sheets, `?raw` included, unless `css.include` names them (`vitest.config.ts`).
