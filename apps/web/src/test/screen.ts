import { fireEvent, screen, waitFor, within } from '@testing-library/react';

/** What a user sees and does, for the tests of whole pages (`renderApp`). */

export const heading = (name: string, options?: { timeout: number }) =>
  screen.findByRole('heading', { level: 1, name }, options);

export const alertText = async () => (await screen.findByRole('alert')).textContent;

/** Waits for the message that says what has just been done. Others may still be shown with it. */
export const outcome = (text: string) =>
  waitFor(() => within(screen.getByRole('status')).getByText(text));

export const field = (label: string) => screen.getByLabelText<HTMLInputElement>(label);

export function type(label: string, value: string): void {
  const input = field(label);
  // The event alone would leave the focus where it was: a test could not see that a page moves it.
  input.focus();
  // With its type, as in a browser: a list with a search takes any other change for one of a password manager.
  fireEvent.input(input, { target: { value }, inputType: 'insertText' });
}

/** Presses a key where the focus is. False when something has replaced what the browser does with it. */
export const typeKey = (key: string, shiftKey = false) =>
  fireEvent.keyDown(document.activeElement ?? document.body, { key, shiftKey });

/** Opens a list and chooses the option that has this text. */
export function choose(label: string, option: string): void {
  field(label).focus();
  fireEvent.click(field(label));
  const item = screen.getByRole('option', { name: option });
  // Base UI ignores a click that did not start on the option.
  fireEvent.pointerDown(item);
  fireEvent.click(item);
}

/** Opens a menu, with the focus on its button as a mouse gives it, and chooses one of its actions. */
export function chooseAction(menu: string, action: string): void {
  screen.getByRole('button', { name: menu }).focus();
  press(menu);
  fireEvent.click(screen.getByRole('menuitem', { name: action }));
}

/** Presses beside what is open: on the last invisible layer that Base UI puts over the page. */
export function pressOutside(): void {
  const layers = document.querySelectorAll('[role="presentation"][style*="inset: 0px"]');
  const target = [...layers].at(-1) ?? document.body;
  fireEvent.pointerDown(target);
  fireEvent.mouseDown(target);
  fireEvent.mouseUp(target);
  fireEvent.click(target);
}

export function press(name: string): void {
  fireEvent.click(screen.getByRole('button', { name }));
}

/** The text tied to a field, which a screen reader says with it. */
export const descriptionOf = (label: string) =>
  document.getElementById(field(label).getAttribute('aria-describedby') ?? '')?.textContent;
