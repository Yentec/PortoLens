import { act, fireEvent, render, screen } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { press } from '../test/screen';
import { useOutcome } from './use-outcome';

function Page() {
  const { outcome, tell } = useOutcome();
  return (
    <>
      <h1 tabIndex={-1}>Title</h1>
      {['First', 'Second'].map((text) => (
        <button
          key={text}
          type="button"
          onClick={() => {
            tell(`${text} done.`);
          }}
        >
          {text}
        </button>
      ))}
      {outcome}
    </>
  );
}

const messages = () => [...screen.getByRole('status').children].map((item) => item.textContent);
const wait = (ms: number) => {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
};

describe('useOutcome (ADR 0043)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    render(
      <StrictMode>
        <Page />
      </StrictMode>,
    );
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows a message for three seconds', () => {
    press('First');

    wait(2999);
    expect(messages()).toEqual(['First done.']);

    wait(1);
    expect(messages()).toEqual([]);
  });

  it('piles the messages up, each with its own three seconds', () => {
    press('First');
    wait(2000);
    press('Second');
    press('Second');
    expect(messages()).toEqual(['First done.', 'Second done.', 'Second done.']);

    wait(1000);
    expect(messages()).toEqual(['Second done.', 'Second done.']);

    wait(2000);
    expect(messages()).toEqual([]);
  });

  it('keeps a message as long as the pointer moved onto it stays', () => {
    press('First');
    const message = screen.getByText('First done.').closest('p') ?? expect.fail();

    fireEvent.pointerMove(message);
    wait(10_000);
    expect(messages()).toEqual(['First done.']);

    fireEvent.pointerLeave(message);
    wait(3000);
    expect(messages()).toEqual([]);
  });

  it('does not keep a message that appears under a pointer at rest', () => {
    press('First');
    fireEvent.pointerEnter(screen.getByText('First done.').closest('p') ?? expect.fail());

    wait(3000);
    expect(messages()).toEqual([]);
  });

  it('gives the focus to the heading when nothing has it, and leaves it otherwise', () => {
    const second = screen.getByRole('button', { name: 'Second' });
    second.focus();
    press('Second');
    expect(document.activeElement).toBe(second);

    second.blur();
    press('First');
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Title' }));
  });
});
