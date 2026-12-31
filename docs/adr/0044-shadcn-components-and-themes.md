# 0044. Components of shadcn/ui, and themes

- Status: Accepted, typed dates and list with a search added by [0047](0047-typed-fields.md), question before a long
  form is left amended by [0048](0048-operation-screens.md)
- Date: 2026-12-29

## Context

0042 made plain pages with the elements of the browser, and left the choice of a component library to the first need
that they do not cover. The pages work, but they do not make anyone want to use the application. The developer
wants a more finished look, the same everywhere, and a choice between two themes.

0042 refused shadcn/ui because of what is under it. Since then, it is built on Base UI by default, the only one of the
three libraries tried in 0042 that a strict CSP leaves whole. Checked again in Edge, on a model of our pages: nothing
is refused, `axe-core` finds nothing, and the dialog and the menu pass their tests in jsdom with `fireEvent`.

## Decision

### Components

- **The look and the behaviour are those of shadcn/ui.** Its components are code to copy, not a package: the ones
  that we use are written in `src/ui`, one at a time, with our names and our rules. Its command line is not
  installed. A later improvement of shadcn/ui does not come by itself.
- **Base UI is under the components that need a behaviour**: the dialog, the lists, the calendar and the menus now,
  the list with a search later. `lucide-react` gives the icons.
- **A button or a text field remains an element of the browser with a look.**
- **`<select>` and `<input type="date">` are replaced everywhere**, on a phone too. They were kept at first; but what
  they open is drawn by the browser, with its font and its colours, and nothing can change it. `Select` keeps what
  the one of the browser did best: the first letters typed go to the right option, among 445 time zones too.
- **The calendar is ours** (`Calendar`, in a popover of Base UI): the days of a month, a list for the month and one for
  the year, and the keyboard of the "grid" pattern of the WAI. It computes on `YYYY-MM-DD` days, in UTC (0005), and
  stops today. Weeks start on Monday in both languages. On a phone, it is at the bottom of the window, in full.
- **A date is chosen, not typed**: enough for the opening of an account. To look at again in lot 6, where many
  operations are entered one after the other.
- **Our components take no `className`.** They need neither `cn` nor `class-variance-authority`, which shadcn/ui
  uses to merge classes, and a page cannot give a button a look of its own.
- An animation is only an entrance, in CSS (`starting:`), without the package of shadcn/ui. The scale does not
  move for those who asked their device for less motion.
- **A press outside of a dialog closes it**, as "Cancel" and Escape do, without a question. It did not at first, to keep
  what was typed; but this is what everyone tries, and the forms are short.
- **A press closes one thing at a time.** The lists and the calendar are modal: beside one that is open in a dialog, the
  press closes it and leaves the dialog. Text selected with the mouse past the edge of a dialog closes nothing.
- **`Card` frames the parts of a page**, and the button for what the page is for is beside its heading.
- **`ActionMenu` holds what can be done with something**: "Actions" on its page, three dots on each line of a list, with
  the name of the line for screen readers. Two buttons on each line were most of what one saw.

### Themes

- **Two themes: "Yentec", orange and blue, the first one seen, and "Neutral"**, black, white and grey. Each has
  a light and a dark version. The user chooses the theme, and "System", "Light" or "Dark".
- **Orange (`#e8940c`) is for the important action** of a page or of a form, once at most. **Blue is for the other
  actions**, as a soft background: the full `#103a5e` of the menu would stand out more than the orange.
- The first blue, `#011627`, was almost black: nobody saw a blue. Both colours are lighter since then.
- **White cannot be read on this orange (2.4 for 4.5), nor this orange on white.** The text of the important buttons is
  dark blue (6.8), and orange is never the colour of a text on a light page.
- Each colour is written once for both versions with `light-dark()`, in `src/styles.css`. `data-theme` and `data-mode`
  on `<html>` choose. A component never writes `dark:`.
- **The colours have the names of shadcn/ui** (`background`, `primary`, `muted-foreground`…), with `link` in
  addition: its components are copied without translating them.
- **`src/styles.spec.ts` computes the contrasts** of the two themes, light and dark, from the style sheet itself.
- **The choice is kept on the device** (`localStorage`), like the language. It is not worth a column and a route, and
  the sign-in page needs it before anyone is known.
- **`public/appearance.js` applies it before the first paint**: the page would otherwise be white for a moment in front
  of someone who has chosen dark. It is a file because the CSP will refuse a script inside of the page.

### Frames of the pages

- **In a workspace, a menu**: a column on the left of a wide window; on a phone, the name of the workspace above, the
  pages in a bar at the bottom, under the thumb, and the settings folded behind a button. These are the same
  elements, moved by CSS: two versions, one of them hidden, would have to agree.
- **Outside of a workspace** (sign-in, emailed links, creation of the workspace, page not found), one card in the
  middle.
- The language, the theme, the light or dark version and the sign-out are together (`Settings`), in both frames.
- **In the Yentec theme, the menu is blue beside a light page too.** Its element has `color-scheme: dark`: everything
  in it takes its dark version, fields and focus included, without other colours to write.
- The style sheet is built for the browsers that have `light-dark()` (`cssTarget`). For older ones, Vite translates
  it in a way that gives one version to the whole page: right in development, and unreadable once built.

### Font

- **Geist**, served by the application (30 kB for Latin letters, once): the same look on every device.

### Sizes

- 36 px high with a mouse, 44 px under a finger (`pointer-coarse:`), where the text of a field has 16 px: Safari
  zooms in on a smaller one.

## Alternatives considered

- **Radix or React Aria under shadcn/ui**: each adds a style that a strict CSP refuses (0042).
- **Installing the command line of shadcn/ui**: it writes files that must be corrected anyway (colours, `dark:`,
  English texts), and adds packages that we do not need.
- **The elements of the browser for lists and dates**: nothing to load nor to maintain, and the list of the phone
  that its user knows; but two looks that do not belong to the application, different in each browser.
- **`react-day-picker`**, the calendar of shadcn/ui: 20 kB more than ours, two packages, days that are local `Date`s,
  and the list of the browser for the month and the year.
- **The components as they are copied**: 33 kB for the button and the dialog, instead of 20.
- **`className="dark"` and the `dark:` classes of shadcn/ui**: each component would have to think of the dark version.
- **A theme stored with the account**: the same on every device, but unknown before the sign-in.

## Consequences

- This replaces what 0042 says of the elements of the browser, of the component library, of the names of the
  colours, of the choice of the theme and of the font. The rest of 0042 stays: accessibility, one look for
  the focus, no colour as the only sign.
- JavaScript grows from 177 to 197 kB, compressed, then to 233 with the lists and the calendar, and to 242
  with the menus.
- The calendar is code to maintain here: its computations (`calendar-days.ts`) and its keyboard have their tests.
- In jsdom, Base UI ignores a click on an option that did not start on it: the tests use `choose` (`src/test`).
- The CSP of the web application (lot 11) needs `font-src 'self'`. `Select` would write a `<style>`, which the CSP
  would refuse, for a layout that we do not use: `CSPProvider` prevents it, for the whole application.
- A new theme is a block of colours in `src/styles.css`, an entry in `src/appearance`, and its name in both languages.
