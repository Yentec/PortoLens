import { render } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import startScript from '../../public/appearance.js?raw';
import { choose, field } from '../test/screen';
import { AppearanceSwitcher } from './appearance-switcher';

const page = document.documentElement;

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

  it('starts with the Yentec theme, light or dark like the device', () => {
    openPage();
    render(<AppearanceSwitcher />);

    expect({ ...page.dataset }).toEqual({});
    expect(field('Theme').textContent).toBe('Yentec');
    expect(field('Display').textContent).toBe('System');
  });

  it('changes the page at once, and the next visits', () => {
    const { unmount } = render(<AppearanceSwitcher />);

    choose('Theme', 'Neutral');
    choose('Display', 'Dark');

    expect({ ...page.dataset }).toEqual({ theme: 'neutral', mode: 'dark' });

    unmount();
    delete page.dataset['theme'];
    delete page.dataset['mode'];
    openPage();
    render(<AppearanceSwitcher />);

    expect({ ...page.dataset }).toEqual({ theme: 'neutral', mode: 'dark' });
    expect(field('Theme').textContent).toBe('Neutral');
    expect(field('Display').textContent).toBe('Dark');
  });

  it('ignores a stored value that does not exist', () => {
    localStorage.setItem('portolens.theme', 'pink');
    openPage();
    render(<AppearanceSwitcher />);

    expect(field('Theme').textContent).toBe('Yentec');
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

    choose('Display', 'Light');

    expect(page.dataset['mode']).toBe('light');
    expect(field('Display').textContent).toBe('Light');
  });
});
