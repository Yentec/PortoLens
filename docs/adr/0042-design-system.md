# 0042. Design system

- Status: Accepted, component library, colours, themes and font replaced by
  [0044](0044-shadcn-components-and-themes.md)
- Date: 2026-12-29

## Context

0036 kept a minimal style sheet until a design system was chosen, before the first screens of the ledger.
These need forms, tables of amounts and a few dialogs. The web application will get a strict CSP
(0013), which refuses the styles that a script adds to the page.

The same page (a dialog with a field, the choice of a time zone, a table of balances) was built four
times, then used with the keyboard in Edge, under a strict CSP, in both themes:

|                                                             | Native elements                | Base UI 1.10.0 | React Aria 1.23.0 | Radix 1.10.0   |
| ----------------------------------------------------------- | ------------------------------ | -------------- | ----------------- | -------------- |
| Added to the bundle, compressed                             | 0.3 kB                         | 48 kB          | 63 kB             | 38 kB          |
| of which the dialog                                         | –                              | 21 kB          | 27 kB             | 19 kB          |
| Refused by a strict CSP                                     | nothing                        | nothing        | one style         | one style      |
| Dialog: focus when it opens, Escape, focus back when closed | yes                            | yes            | yes               | yes            |
| "paris" finds `Europe/Paris`                                | no, `Europe/Par` does          | yes            | yes               | no such list   |
| Tests in jsdom with `fireEvent`                             | `showModal` has to be imitated | the list fails | pass              | the list fails |

## Decision

### Components

- **The elements of the browser first** (replaced by 0044): `<dialog>`, `<select>`, `<input type="date">`. They bring the
  keyboard, the focus and screen readers without a dependency.
- **No component library for now.** One is chosen with the first need that they do not cover, probably a
  list with a search for the categories (lot 6). Base UI respects the CSP; React Aria is easier to test.
  Inside a native `<dialog>`, the list of Base UI must be rendered in the dialog: elsewhere in the page, it
  cannot be clicked.
- **What several pages share is a component** of `src/ui`, created with its first use, never in advance. Pages
  put components together: a long list of classes is not repeated from one page to another.

### Styles

- **Tailwind 4**, whose style sheet is written by the build: nothing runs in the browser, and the CSP has
  nothing to refuse.
- **The colours have the name of their role** (`page`, `ink`, `muted`, `line`, `accent`, `on-accent`, `danger`) and are
  written once, for both themes, in `src/styles.css`. The palette of Tailwind is removed: its colours
  have no dark version.
- **The theme is the one of the device**, without a setting: `light-dark()` chooses. This needs a
  browser of the middle of 2024 or later.
- **Links, fields and the focus have their look in the base of `src/styles.css`**, not in a component: a new
  type of field cannot look different by omission.
- Prettier sorts the classes (`prettier-plugin-tailwindcss`), with `npm run format`.

### Appearance

- **Plain and practical: the design never makes the application harder to use.** One accent colour, the font
  of the device, no decoration that carries no information, and no icon without a text.
- **A colour is never the only sign** of something: a negative balance has its sign, a refused field its
  message.
- Amounts are aligned on the right, with digits of the same width.
- What the keyboard reaches has the same visible outline everywhere.
- Pages are readable on a phone first.

### Accessibility

- **`axe-core` checks every page in the tests** (`src/accessibility.spec.tsx`). A page of the router that is
  missing from its list fails.
- jsdom draws nothing: the contrasts, in both themes, are checked in a real browser when a colour or a
  component changes.

## Alternatives considered

- **A component library from the start**: at least 38 kB, a quarter of the application, for needs that the
  elements of the browser cover.
- **`shadcn`**: components copied into the repository, to maintain here, on top of one of these libraries.
- **A complete library** (Mantine, MUI): their appearance, and more code to load.
- **CSS Modules**: no dependency, but a name for each class, and a scale of sizes to keep by hand.
- **A choice of theme in the application**: one more setting to store. It can come later without changing the
  colours, by setting `color-scheme`.
- **`eslint-plugin-jsx-a11y`**: does not declare the support of ESLint 10.

## Consequences

- Four development dependencies (`tailwindcss`, `@tailwindcss/vite`, `prettier-plugin-tailwindcss`,
  `axe-core`), and none in the browser.
- A class that does not exist, such as `text-red-500`, gives no error, only no style.
- The choice of a time zone does not search inside the names; the one of the browser is chosen from the
  start (0036).
