# 0043. Screens of the ledger

- Status: Accepted
- Date: 2026-12-29

## Context

0036 always opens the home page after a sign-in. This was enough with one page; it no longer is once an
address leads to a precise screen, or when a session ends while someone is working. 0036 set one
condition: only a path of the application may be accepted, otherwise a link could send the user to another
site.

Checked with TanStack Router 1.171, in Edge: when a page meets a 401 while it loads, the cache of TanStack Query
opens the sign-in page before the route can. The redirection of the route changed nothing, and lost the
page that was asked for.

## Decision

### Page asked for before signing in

- **It is kept in the state of the entry of the browser history** (`requestedPage`), not in the address.
  Only the application can write there: a link cannot choose the page that opens after a sign-in.
- It is the whole address of the page, with its search and its fragment. It survives a reload of the
  sign-in page, not a detour by an email.
- It also opens when the session was opened in another tab.
- **A sign-out asked for by the user keeps nothing.** When a session ends by itself, the next person to sign in
  on this tab may be someone else: the page of another workspace is "page not found" for them (0009).
- **Only `createApp` opens the sign-in page after a 401**, whether a page was loading or already open. The routes
  no longer do it.

### Pages of a workspace

- Under `/workspaces/:workspaceId`, one address per page: `/accounts`, `/categories`. The workspace itself leads
  to the accounts, until there is a dashboard (lot 9).
- **A menu with the name of the workspace is above every page.** Who is signed in and the way out are in the
  header.
- **The parent route checks the identifier and loads the workspace before the pages load anything**
  (`beforeLoad`): the loaders of nested routes run together, and would call the API with an unchecked value.
- **Pages read their lists in the cache of TanStack Query** (`useSuspenseQuery`), which their loader fills. The
  loader returns nothing: the router would keep a copy of the amounts after a sign-out.
- Archived items are folded at the end of the page, with their number.
- There is no total of the accounts (0041), and the page says that the balance of an investment account is what
  was paid in, not its value (0007).

### Amounts

- **`formatMoney` writes them with `Intl`, from the text of the API**: `Intl` accepts a decimal text, whatever its
  length, and is exact. A number would round the largest amounts.

## Alternatives considered

- **A parameter of the address** (`/sign-in?next=…`): survives a copied address, but anyone can write it: each
  value must be checked, and an omission is a security hole.
- **The dashboard as the first page now**: it would be empty until lot 9.
- **`sessionStorage`**: one more place to empty at the right time, shared by all the entries of the tab.

## Consequences

- The contract of the amounts brings `decimal.js` to the browser: 18 kB more, compressed. The build now puts the
  libraries in files of their own, which browsers keep when only the application changes.
- Someone who has no account yet, or has to confirm their address, arrives on the home page.
