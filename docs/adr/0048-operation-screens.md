# 0048. Screens of the operations

- Status: Accepted
- Date: 2026-12-30

## Context

0045 and 0046 give the routes of the transactions and of the operation list. It remains to say how they are shown, found
and entered. Entering an operation is what one does every day: it has to stay as quick as a line of a spreadsheet.

The developer tried the choices below on a model made with our own components, before the code.

This ADR covers the list, the entry, the split of an amount, the corrections and the operations on the page of an
account.

## Decision

### List

- **"Operations" is between the accounts and the categories in the menu.** The workspace still opens on the accounts,
  until there is a dashboard (lot 9).
- **The operations are grouped by day**, with the year when it is not this one. A line has the label, the categories,
  the account and the amount.
- **An amount has its sign, for an income too, and a soft colour**: green when money comes in, red when it goes out.
  The sign says the same without the colour (0042). An opening has neither: it is a balance, not money that comes in.
  A voided operation has no colour: it no longer counts.
- **A note is behind a "Note" badge**, which shows it under the mouse, with a press or with Enter. It is not a
  tooltip: a finger has nothing to hover with.
- With the filter by account, the line gives the balance after the operation (0046) instead of the name of the account.
- **"Show more" reads the next 50.** On the last page, the button goes away: the first new line takes the focus that
  it had.
- **After a write, every page that was read is read again**, one after the other: the place of the user does not change.
- An operation that is on two pages, because someone changed its date between the two, is shown once.

### Search and filters

- **The search is always there; the filters are behind a button that tells how many are in use.** They apply as soon as
  they change, and the search once the typing stops for 0.3 s. The former list stays until the new one is there.
- A cross erases the search, in every browser, and gives the focus back to the field.
- **The filters are in the address of the page**: a reload keeps them, and going back undoes the last one.
- **The searched text is not**: it would stay in the history of the browser, and may reveal a health matter (0013).
- What the API would refuse in an address is left out, one filter at a time: the rest of the link still works.
- **The periods have a name**: this month, last month, this year, or chosen dates. The address has their two days, so
  a link keeps showing the same operations next month. A named period goes to its last day, even when it has not come:
  in January, this month and this year would otherwise be the same.
- A chosen day that makes the period end before it begins empties the other one, in front of the user.
- Archived accounts and categories come last in their lists: they still have operations.

### Entry

- **A dialog over the list**, whose focus starts on the date, with its text selected: what one types replaces it. The
  keys Tab and Enter are enough for all of it.
- **"Expense" or "Income", and an amount without a sign**: nobody types `-45.90` for a purchase. Each new operation
  starts as an expense. A sign that is typed, or pasted from a bank, makes this choice and leaves the field. A refund
  is an income in a category of expenses (0006): the direction does not filter the categories.
- **The categories are under two titles**, expenses then income, without the archived ones. The accounts are those that
  accept an operation: neither archived, nor an investment account (0007). Without any, there is no button.
- The account is the one of the filter, otherwise the last one that was used, otherwise the first one.
- **The day is the one when the form opens**, not the page: a tab that is open since the day before would
  otherwise offer that day, and refuse today. The filters do the same.
- **"Add another one" keeps the dialog open**, with the account and the date of the operation that was just added. The
  rest is empty, and the focus is on the date again. It is a checkbox and not a second button: Enter always does the
  same thing, which is to save. The dialog says what was added, since the messages of the page are behind it.
- "Fixed charge" and the note are folded: most operations have neither.
- **Escape and a press outside ask first when something would be lost**, which amends 0044 for this form: it is longer
  than those of an account or a category. The form is compared with what it was when it appeared: erasing what was typed
  leaves nothing to lose. "Cancel" asks nothing: it says what it does.

### Split

- **One category at first, and a button to split**: most operations have one. The first line then has the category
  that was chosen, and an empty amount. A line that is alone again has all of the amount.
- **What is left to split is always in sight, and nothing is filled without a word.** One button puts the rest on the
  first line without an amount. It appears once another line has one: before that, the rest is all of it.
- **The amounts of the lines have no sign either**: they go the same way as the operation. One that starts with `-`
  goes the other way: a discount on a purchase (0045). It does not change the choice between an expense and an income.
- **An operation whose lines do not add up is not sent** (`O2`). Any of the amounts may be the wrong one: they are all
  marked, until it adds up. The API keeps the rule; the form only says it sooner.
- The lines stay in the order in which they were added. A note on a line exists in the API only.

### Correction

- **A press anywhere on a line opens its operation, in the form that added it.** Three dots at the end of the line
  offer the same, and to void it. An opening has neither: it is corrected with its account (0041). Nor has a voided
  operation (`O7`).
- "Fixed charge" and the note are unfolded when the operation has one. A split shows its lines at once, and the focus
  still starts on the date.
- **What the screen does not show is sent back as it was**: the identifier of each line, and its note. A line that is
  added has no identifier, and one that is removed is left out (0045). A note of several lines, which only the API can
  write, becomes one line.
- **An archived account or category stays in the form of the operation that has it**, marked as archived. The others
  are not offered (`K3`).
- **After a conflict, what was typed stays, with the current state under it** (0043). Saving again replaces that
  state. A line that someone else removed is then sent as a new one.
- **The operation is read again by itself after a write.** The list may no longer have it, because of a filter, of its
  new date or of a page that was not read: the dialog would lose its version, or close on what is being typed.

### Voiding

- **A question comes first**, with the label and the amount: the operation no longer counts in the balance, stays in
  the history, and this is final (0045). The buttons are "Void the operation" and "Keep it", never "Cancel": in
  French, it is also the word for voiding.
- The list then leaves it out, unless the filter asks for the voided ones (0046).
- **A refusal is shown in the question**, which stays open. After a conflict, it shows what the operation has become
  before the user confirms again.

### Page of an account

- **It has the operations of the account under its balance**, the same list as the page of the operations: they are
  opened, corrected and voided from here too. Each line has the balance after it (0046), and not the name of the
  account.
- **"Add an operation" starts on this account.** An archived account (`A5`) and an investment account (0007) have no
  such button, but still show their operations.
- **Neither search nor filter, but a link to the page that has them**, already on this account. The voided operations
  are there too, with their filter.
- Going from the page of an account to another one starts the page again: a dialog that was open was about the former
  one.

## Alternatives considered

- **A green or red background for the whole line**: most operations are expenses, so that the list is red from top to
  bottom, and nothing stands out. Tried on the model, as was a coloured pill around the amount, which weighs on every
  line and says nothing more.
- **The text of the note on the line**: it may have 500 characters, for a list that one reads at a glance.
- **Endless scrolling**: one loses one's place, and never reaches what is under the list.
- **Going back to the first page after a write**: quicker for the API, but the line that was corrected would disappear.
- **The name of the period in the address**: the same link would show something else each month.
- **A message for an address with a wrong filter**: only a link written by hand has one.
- **The filters always open**: four fields between the button of the page and the list, for an occasional use.
- **A line at the top of the list instead of a dialog**: quicker to reach, but it has no place for a split nor for a
  problem, and does not fit on a phone.
- **"Save and add another one" beside "Save"**: Enter can only do one of the two, and a series needs it for the other.
- **Asking in every dialog**: a name is typed again in a second.
- **The last line that takes the rest by itself**: it would also hide a mistake in another line.
- **Lines from the start, for every operation**: two more fields for a coffee.
- **The search and the filters on the page of an account too**: they are in the address of one page, and the same
  thing would be in two places.
- **A few operations only, with a link to the others**: the balances are read from one line to the next.
- **A page for each operation**: one would lose one's place in the list, for a form that fits in a dialog.
- **Undoing a voiding from its message, instead of a question**: the API has nothing that restores an operation (0045).
- **The version that the list has, for the dialog**: a second save after a conflict would be refused for ever once the
  operation has left the list.

## Consequences

- `FormDialog` is for a form that is long to fill in again, `Dialog` for the others.
- After each operation of a series, every page of the list that was read is read again before the next one can be typed.
- `Combobox`, `Select` and `DatePicker` have two uses: in a form that sends them, or with a `value` that the page
  keeps. A date is then told once it is complete, not at each key: `1` is a day too, on the way to `12/03`.
- Saving or voiding an operation reads it once more, besides the pages of the list.
- The loader of the page does not depend on the filters (`loaderDeps`): when the next list is slow, the router would
  replace the page, and the field that has the focus with it.
- After many "Show more", a write is as slow as reading all these pages again: to measure with real use.
