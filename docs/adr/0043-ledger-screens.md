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

- Under `/workspaces/:workspaceId`, one address per page: `/accounts`, `/accounts/:accountId`,
  `/categories`. The workspace itself leads
  to the accounts, until there is a dashboard (lot 9).
- **A menu with the name of the workspace is beside every page**, with who is signed in and the way out (0044).
- **The parent route checks the identifier and loads the workspace before the pages load anything**
  (`beforeLoad`): the loaders of nested routes run together, and would call the API with an unchecked value.
- **Pages read their lists in the cache of TanStack Query** (`useSuspenseQuery`), which their loader fills. The
  loader returns nothing: the router would keep a copy of the amounts after a sign-out.
- Archived items are folded at the end of the page, with their number.
- **The accounts are in one card for each kind**, because their balances do not mean the same thing. A kind without an
  account has no card. The line of an account is a link as a whole.
- There is no total of the accounts (0041), and the page says that the balance of an investment account is what
  was paid in, not its value (0007).

### Changes

- **`useApiPut` changes an entity** with the version that is on the screen; `useApiPost` takes a version too, for the
  commands (`/archive`). `ApiForm` sends a `PUT` when it has a `version`, a `POST` otherwise. Both send a lost request
  again once (0027): the API answers 200 to a `PUT` that is already made (0038).
- **After any write in a workspace, what is on the screen is read again before the write counts as done**
  (`refreshWorkspace`), refusals included. One operation changes several balances, and a forgotten list would show
  a wrong one. No page does it itself.
- **After a conflict (412), what was typed stays.** The form shows the current state of the entity; sending it
  again replaces this state, with its new version. Until then the form keeps the version that it opened with, even
  when the list has been read again behind it: a newer version sent without a word would replace the change of
  someone else.
- A short form opens in a dialog, over its list. Escape, "Cancel" and a press outside leave it without a question.
- **What can be undone is not confirmed**: a category is archived from its menu, and restored the same way.
  An account asks first when its balance is not zero (0041): it leaves the list with its money.
- **The name, the opening and the archiving of an account are three actions in the menu of its page**, as they are three routes
  (0041). The page finds the account in the list: when it is not there, the list is read again before the page says
  "not found".
- A component whose command changes with the state of the entity (`/archive`, then `/unarchive`) has a `key` that
  changes with it. TanStack Query gives the new options of a component to its request in progress: a lost archiving,
  sent again, would restore the account.
- **A message says what has just been done** (`useOutcome`), for three seconds, or as long as the pointer moved
  onto it stays there. Several messages pile up, each with its own time. Nothing is said there only: the list shows the change too, and a
  problem stays on the page.
- When the button that was pressed has gone with the change, the heading of the page takes the focus: the message is
  about to go too.

### Amounts

- **`formatMoney` writes them with `Intl`, from the text of the API**: `Intl` accepts a decimal text, whatever its
  length, and is exact. A number would round the largest amounts.
- **They are typed the way their user writes them**, and `readAmount` turns the text into the one of the API (0039):
  `1234,56`, `1234.56`, `1 234,56 €` and `1,234.56` are the same amount, whatever the language, pasted text
  included.
- **What could be read in two ways is refused**: `1,234` is one euro and something for some, more than a thousand
  for others. The form says how to write it.
- The field has no numeric keyboard on phones: the one of an iPhone has no minus sign (WebKit bug 193825).

### Dates

- **A date is chosen in a calendar** (0044), in the language of the application. It starts today, in the time zone of
  the workspace (0005), and stops there. The API remains the judge (`O6`).

### Forms

- **A field may fill a property inside of another**, as `opening.date` does, one level deep. This completes 0036.

## Alternatives considered

- **A parameter of the address** (`/sign-in?next=…`): survives a copied address, but anyone can write it: each
  value must be checked, and an omission is a security hole.
- **Asking to reload the page after a 412**: what was typed is lost.
- **Changing the list in the cache from the answer**: the order of the names is the one of the database (0040), and
  the balances come from several operations.
- **Reading the amounts in the language of the interface only**: a French user on the English interface would type
  `1.234,56` or `12,50` and get another amount, or a refusal.
- **`<input type="number">`**: it refuses pasted text without a word, and the wheel of the mouse can change the amount.
- **The dashboard as the first page now**: it would be empty until lot 9.
- **`sessionStorage`**: one more place to empty at the right time, shared by all the entries of the tab.

## Consequences

- The contract of the amounts brings `decimal.js` to the browser: 18 kB more, compressed. The build now puts the
  libraries in files of their own, which browsers keep when only the application changes.
- Someone who has no account yet, or has to confirm their address, arrives on the home page.
