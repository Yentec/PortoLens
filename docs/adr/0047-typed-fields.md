# 0047. Fields that are typed

- Status: Accepted
- Date: 2026-12-30

## Context

0044 has lists and dates that are chosen, not typed, and leaves two things to look at again in lot 6: a list with a
search, and a date that can be typed. Many operations are entered one after the other, with the keyboard, where each
extra key counts.

Tried in Edge with real keys, in a dialog and with a strict CSP, the `Combobox` of Base UI refuses nothing and closes
without the dialog. As it is, it also:

- empties the field without a word when a search is left with Tab;
- sends the form with the former value when Enter follows a search that finds nothing;
- erases what is chosen when Escape is pressed on a closed list, instead of closing the dialog;
- adds what is typed to the name that is there: `Coursessal`;
- finds neither `soeur` in "Sœurs" nor `sante epa` in "Épargne santé".

## Decision

### List with a search

- **`Combobox` (`src/ui`) is for a choice among many**: the time zones now, the categories with the screens of the
  transactions. `Select` stays for a few values: an account, a language, a theme.
- **One types in the field itself.** The arrow on its right opens the list for a mouse or a finger, and is not a stop of
  the Tab key: the arrow down does the same from the field.
- **Enter and Tab choose the first option found**, or the one that the arrows have reached. Tab only does it for a
  search: going through a field changes nothing.
- **A form never leaves while the list is open.** When a search finds nothing, Enter closes the list, and what was
  chosen comes back.
- **Escape closes the list, then the dialog.** To choose nothing, one erases the text.
- **What is typed replaces the name that is there**: the name is selected each time that it is not a search.
- **Each word of a search is the beginning of a word of the option**, in any order, without case nor accents. The first
  option is chosen without being looked at: with a search anywhere in the words, as in the list of operations (0046),
  `s` would give "Courses" before "Santé".
- **An option is not created from the list**: a typing mistake would become a category.
- **A time zone is shown with its offset from UTC**: `Europe/Paris (UTC+1)`. It is the one of today, which agrees with
  the clock on the wall: Paris is `UTC+2` in summer. A plus sign before a digit is a part of its word: `utc-5` would
  find `UTC+5` as well.

### Date

- **A date is typed in the field, or chosen in the calendar of 0044**, that the button on its right opens. As for the
  list, this button is not a stop of the Tab key: the arrow down does the same.
- **Several ways to write the same day**: `28/12`, `28/12/26`, `28/12/2026`, with `/`, `.`, `-` or a space, and
  `2026-12-28`. Digits alone are enough (`2812`, `281226`, `28122026`): the numeric keyboard of an iPhone has no `/`.
- **The month is first in English**, as the application writes it.
- **The missing part is the one of today.** `28` is a day of this month, never of another one. Without a year, a day
  that has not come this year is one of last year, when that is less than six months back: `28/12` in January. Two
  digits are a year of this century.
- **What is not sure is refused, never guessed**: `12/28` in French, a day that does not exist, a day that has not come.
  Tomorrow, typed by mistake, does not become a day of last year.
- **When the field is left, the day is written in full**, with the year that was understood. What could not be read
  stays as it was typed, and the form says what it expects when it is sent, as for an amount (0043).
- **What is typed replaces the day that is there**: it is selected when the field is entered. A second press places
  the caret.
- **After the calendar, the focus is in the field**, but on the button under a finger: the keyboard of the phone would
  open.

## Alternatives considered

- **A button that opens a list with the search inside of it**, as shadcn/ui also shows: one key more for each field.
  Letters typed on the closed button choose an option as well, and not the right one: `ecol` gave "Loisirs".
- **`Select` for the categories**: the first letters go to the right option, but only from the beginning of its name,
  and with its accents.
- **The options that begin with the search first, then the others**: the order of the list would change with each
  letter.

- **`<input type="date">`**: its calendar cannot take our look (0044), and the day comes before the month in the
  language of the browser, not in the one of the application.
- **One field for the day, one for the month, one for the year**: three stops of the Tab key for each date.
- **The offset of a time zone in winter, all year round**: always the same, but one hour away from the clock in summer.

## Consequences

- This amends 0044: `src/ui` has a list with a search, and a date can be typed.
- JavaScript grows from 242 to 255 kB, compressed. Base UI has its own file: with it, the one of the libraries went over
  the 500 kB from which Vite warns.
- While the list is open, Base UI adds two hidden buttons for screen readers, named "Dismiss" in every language. Its
  version 1.10 has no option for this name.
- A test types with an `input` event that has its `inputType` (`type`, in `src/test/screen.ts`): for the list, any other
  change comes from a password manager, and does not open it.
- Neither jsdom nor a first look shows the selection of the text: only a real browser tells what a key or a press leaves
  selected.
