import { fireEvent, screen } from '@testing-library/react';

/** What a user sees and does, for the tests of whole pages (`renderApp`). */

export const heading = (name: string, options?: { timeout: number }) =>
  screen.findByRole('heading', { level: 1, name }, options);

export const alertText = async () => (await screen.findByRole('alert')).textContent;

export const field = (label: string) => screen.getByLabelText<HTMLInputElement>(label);

export function type(label: string, value: string): void {
  const input = field(label);
  // The event alone would leave the focus where it was: a test could not see that a page moves it.
  input.focus();
  fireEvent.change(input, { target: { value } });
}

export function press(name: string): void {
  fireEvent.click(screen.getByRole('button', { name }));
}

/** The text tied to a field, which a screen reader says with it. */
export const descriptionOf = (label: string) =>
  document.getElementById(field(label).getAttribute('aria-describedby') ?? '')?.textContent;
