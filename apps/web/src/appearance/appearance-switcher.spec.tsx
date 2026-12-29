import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import startScript from '../../public/appearance.js?raw';
import { AppearanceSwitcher } from './appearance-switcher';

const page = document.documentElement;
const select = (name: string) => screen.getByRole<HTMLSelectElement>('combobox', { name });
const choose = (name: string, option: string) =>
  fireEvent.change(select(name), { target: { value: option } });

/** What index.html runs before the application. */
function openPage(): void {
  const script = document.createElement('script');
  script.textContent = startScript;
  document.head.append(script);
  script.remove();
}

describe('AppearanceSwitcher (ADR 0044)', () => {
  beforeEach(() => {
    delete page.dataset['theme'];
    delete page.dataset['mode'];
  });

  it('starts in orange and blue, light or dark like the device', () => {
    openPage();
    render(<AppearanceSwitcher />);

    expect({ ...page.dataset }).toEqual({});
    expect(select('Theme').selectedOptions[0]?.text).toBe('Orange and blue');
    expect(select('Display').selectedOptions[0]?.text).toBe('System');
  });

  it('changes the page at once, and the next visits', () => {
    const { unmount } = render(<AppearanceSwitcher />);

    choose('Theme', 'neutral');
    choose('Display', 'dark');

    expect({ ...page.dataset }).toEqual({ theme: 'neutral', mode: 'dark' });

    unmount();
    delete page.dataset['theme'];
    delete page.dataset['mode'];
    openPage();
    render(<AppearanceSwitcher />);

    expect({ ...page.dataset }).toEqual({ theme: 'neutral', mode: 'dark' });
    expect(select('Theme').value).toBe('neutral');
    expect(select('Display').value).toBe('dark');
  });

  it('ignores a stored value that does not exist', () => {
    localStorage.setItem('portolens.theme', 'pink');
    openPage();
    render(<AppearanceSwitcher />);

    expect(select('Theme').value).toBe('colour');
  });

  it('works without the storage of the browser', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError');
    });
    openPage();
    render(<AppearanceSwitcher />);

    choose('Display', 'light');

    expect(page.dataset['mode']).toBe('light');
    expect(select('Display').value).toBe('light');
  });
});
