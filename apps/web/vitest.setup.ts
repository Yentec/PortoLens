import { cleanup } from '@testing-library/react';
import i18next from 'i18next';
import { afterEach, beforeAll, beforeEach, vi } from 'vitest';

import { initI18n } from './src/i18n/init-i18n';

// Translations are loaded once, like in main.tsx (jsdom's browser language is en-US).
beforeAll(async () => {
  await initI18n();
});

// The router scrolls to the top of each page: jsdom only has a scrollTo that logs an error.
beforeEach(() => {
  vi.spyOn(window, 'scrollTo').mockReturnValue(undefined);
});

// jsdom has no modal dialogs. This imitates what our code relies on: `open`, the `close` event, and the focus
// that goes back. What the browser does with the keyboard is checked in a browser (ADR 0042).
beforeAll(() => {
  const openers = new WeakMap<HTMLDialogElement, Element | null>();
  HTMLDialogElement.prototype.showModal = function () {
    openers.set(this, document.activeElement);
    this.open = true;
    this.querySelector<HTMLElement>('input, select, button')?.focus();
  };
  HTMLDialogElement.prototype.close = function () {
    if (this.open) {
      this.open = false;
      (openers.get(this) as HTMLElement | null)?.focus();
      setTimeout(() => this.dispatchEvent(new Event('close')));
    }
  };
});

// Every test starts from the same state: empty DOM, English, no stored preference.
afterEach(async () => {
  cleanup();
  localStorage.clear();
  await i18next.changeLanguage('en');
});
