import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import i18next from 'i18next';
import { StrictMode, useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { DateField } from '../forms/date-field';
import { choose, field, press, pressOutside, type, typeKey } from '../test/screen';
import { DatePicker } from './date-picker';
import { Dialog } from './dialog';

const TODAY = '2026-12-29';

/** The field in a dialog, as in the forms. */
async function showField(defaultValue: string) {
  const onClose = vi.fn();
  render(
    <StrictMode>
      <Dialog title="Add" onClose={onClose}>
        <form aria-label="Form">
          <DateField
            name="date"
            label="Day"
            expected="Choose a day."
            defaultValue={defaultValue}
            today={TODAY}
          />
        </form>
      </Dialog>
    </StrictMode>,
  );
  await waitFor(() => {
    expect(document.activeElement).toBe(field('Day'));
  });
  return onClose;
}

const calendarIsReached = () =>
  waitFor(() => {
    expect(document.activeElement?.closest('table')).toBeTruthy();
  });

async function openCalendar(defaultValue: string) {
  const onClose = await showField(defaultValue);
  press('Choose a date');
  await calendarIsReached();
  return onClose;
}

const sent = () =>
  new FormData(screen.getByRole<HTMLFormElement>('form', { hidden: true })).get('date');
const reached = () => document.activeElement?.getAttribute('aria-label');
const isUnavailable = (name: string) =>
  screen.getByRole('button', { name }).getAttribute('aria-disabled');

/** What is selected in the field: the next key replaces it. */
const selected = () => {
  const { value, selectionStart, selectionEnd } = field('Day');
  return value.slice(selectionStart ?? 0, selectionEnd ?? 0);
};

describe('typed date (ADR 0047)', () => {
  it('sends the day that is typed, and writes it in full when the field is left', async () => {
    await showField('2026-12-15');
    expect(field('Day').value).toBe('12/15/2026');
    expect(sent()).toBe('2026-12-15');

    type('Day', '1207');

    // Enter sends the form from the field, without leaving it.
    expect(sent()).toBe('2026-12-07');
    expect(field('Day').value).toBe('1207');
    fireEvent.blur(field('Day'));
    expect(field('Day').value).toBe('12/07/2026');
    expect(sent()).toBe('2026-12-07');
  });

  it.each(['28/12', '12/30', 'soon', ''])(
    'sends nothing for what is not a day up to today, and leaves it there (%s)',
    async (text) => {
      await showField('2026-12-15');

      type('Day', text);
      fireEvent.blur(field('Day'));

      expect(sent()).toBe('');
      expect(field('Day').value).toBe(text);
    },
  );

  it('is written the other way round when the language changes, and remains the same day', async () => {
    await showField('2026-12-15');
    type('Day', '3/5');
    fireEvent.blur(field('Day'));

    await act(() => i18next.changeLanguage('fr'));

    expect(field('Day').value).toBe('05/03/2026');
    expect(sent()).toBe('2026-03-05');
  });

  it('is replaced by what is typed next', async () => {
    await showField('2026-12-15');
    expect(selected()).toBe('12/15/2026');

    // The press that enters the field selects it again: the browser has just placed the caret.
    screen.getByRole('button', { name: 'Choose a date' }).focus();
    fireEvent.mouseDown(field('Day'));
    field('Day').focus();
    field('Day').setSelectionRange(3, 3);
    fireEvent.click(field('Day'));
    expect(selected()).toBe('12/15/2026');

    // The next one is there to correct a digit.
    fireEvent.mouseDown(field('Day'));
    field('Day').setSelectionRange(3, 3);
    fireEvent.click(field('Day'));
    expect(selected()).toBe('');
  });

  it('opens the calendar with the arrow down, on the day that is typed', async () => {
    await showField('2026-12-15');
    type('Day', '3/5');

    // The caret stays where it is.
    expect(typeKey('ArrowDown')).toBe(false);

    await calendarIsReached();
    expect(reached()).toBe('Thursday, March 5, 2026');
    typeKey('Escape');
    await waitFor(() => {
      expect(document.activeElement).toBe(field('Day'));
    });
    expect(sent()).toBe('2026-03-05');
  });

  it('opens the calendar on today when no day could be read', async () => {
    await showField('2026-12-15');
    type('Day', 'soon');

    typeKey('ArrowDown');

    await calendarIsReached();
    expect(reached()).toBe('Tuesday, December 29, 2026');
    expect(screen.queryByRole('gridcell', { selected: true })).toBeNull();
    press('Monday, December 28, 2026');
    expect(field('Day').value).toBe('12/28/2026');
    expect(sent()).toBe('2026-12-28');
  });

  it('does not take the focus from a finger: the keyboard of a phone would open', async () => {
    await openCalendar('2026-12-15');
    const day = screen.getByRole('button', { name: 'Monday, December 7, 2026' });

    fireEvent.pointerDown(day, { pointerType: 'touch' });
    fireEvent.click(day);

    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Choose a date' }));
    });
    expect(sent()).toBe('2026-12-07');
  });

  it('is one stop only of the Tab key', async () => {
    await showField('2026-12-15');

    expect(screen.getByRole('button', { name: 'Choose a date' }).tabIndex).toBe(-1);
  });
});

describe('day that its caller keeps (ADR 0048)', () => {
  function showFilter(initial?: string) {
    const onChange = vi.fn();
    function Filter() {
      const [value, setValue] = useState(initial);
      return (
        <>
          <label htmlFor="day">Day</label>
          <DatePicker
            id="day"
            today={TODAY}
            value={value}
            onChange={(day) => {
              onChange(day);
              setValue(day);
            }}
          />
          <button
            onClick={() => {
              setValue('2026-11-01');
            }}
          >
            November
          </button>
        </>
      );
    }
    render(<Filter />);
    return onChange;
  }

  it('is told once the typing is over, and not at each key', async () => {
    const onChange = showFilter();
    expect(field('Day').value).toBe('');

    type('Day', '1');
    type('Day', '12/03');
    expect(onChange).not.toHaveBeenCalled();
    typeKey('Enter');
    expect(onChange).toHaveBeenCalledTimes(1);
    fireEvent.blur(field('Day'));

    expect(onChange.mock.calls).toEqual([['2026-12-03']]);
    expect(field('Day').value).toBe('12/03/2026');
    typeKey('ArrowDown');
    await calendarIsReached();
    press('Monday, December 7, 2026');
    expect(onChange).toHaveBeenLastCalledWith('2026-12-07');
  });

  it('comes back when what is typed is not a day, and leaves when it is erased', () => {
    const onChange = showFilter('2026-12-15');

    type('Day', '28/12');
    fireEvent.blur(field('Day'));
    expect(field('Day').value).toBe('12/15/2026');
    expect(onChange).not.toHaveBeenCalled();

    type('Day', ' ');
    fireEvent.blur(field('Day'));
    expect(field('Day').value).toBe('');
    expect(onChange.mock.calls).toEqual([[undefined]]);
  });

  it('follows its caller', () => {
    showFilter('2026-12-15');
    type('Day', '12/1');

    press('November');

    expect(field('Day').value).toBe('11/01/2026');
  });
});

describe('DatePicker (ADR 0044)', () => {
  it('opens on the chosen day, then sends another one', async () => {
    await openCalendar('2026-12-15');
    expect(reached()).toBe('Tuesday, December 15, 2026');
    expect(screen.getByRole('gridcell', { selected: true }).textContent).toBe('15');

    press('Monday, December 7, 2026');

    expect(screen.queryByRole('grid')).toBeNull();
    expect(sent()).toBe('2026-12-07');
    expect(field('Day').value).toBe('12/07/2026');
    await waitFor(() => {
      expect(document.activeElement).toBe(field('Day'));
    });
  });

  it.each([
    ['ArrowLeft', false, 'Monday, December 14, 2026'],
    ['ArrowRight', false, 'Wednesday, December 16, 2026'],
    ['ArrowUp', false, 'Tuesday, December 8, 2026'],
    ['ArrowDown', false, 'Tuesday, December 22, 2026'],
    ['Home', false, 'Monday, December 14, 2026'],
    ['End', false, 'Sunday, December 20, 2026'],
    ['PageUp', false, 'Sunday, November 15, 2026'],
    ['PageUp', true, 'Monday, December 15, 2025'],
  ])('moves with the key %s (with Shift: %s)', async (key, shiftKey, expected) => {
    await openCalendar('2026-12-15');

    typeKey(key, shiftKey);

    expect(reached()).toBe(expected);
    expect(sent()).toBe('2026-12-15');
  });

  it('stops today, and on the first day that the contracts accept', async () => {
    await openCalendar('2026-12-15');

    typeKey('PageDown');

    expect(reached()).toBe('Tuesday, December 29, 2026');
    typeKey('ArrowRight');
    expect(reached()).toBe('Tuesday, December 29, 2026');
    expect(isUnavailable('Next month')).toBe('true');
    expect(isUnavailable('Previous month')).toBe('false');
    expect(
      screen.getByRole<HTMLButtonElement>('button', { name: 'Wednesday, December 30, 2026' })
        .disabled,
    ).toBe(true);

    choose('Year', '1900');
    choose('Month', 'January');

    expect(screen.getByRole('grid', { name: 'January 1900' })).toBeDefined();
    expect(isUnavailable('Previous month')).toBe('true');
    press('Previous month');
    expect(screen.getByRole('grid', { name: 'January 1900' })).toBeDefined();
  });

  it('goes to another year, without the months that have not come', async () => {
    await openCalendar('2024-02-29');

    choose('Year', '2023');
    expect(screen.getByRole('grid', { name: 'February 2023' })).toBeDefined();
    choose('Month', 'December');
    const next = screen.getByRole('button', { name: 'Next month' });
    next.focus();
    press('Next month');
    // Ready for another press: only the keys of the days move the focus.
    expect(document.activeElement).toBe(next);
    press('Sunday, January 28, 2024');

    expect(sent()).toBe('2024-01-28');
  });

  it.each([
    ['Escape', () => typeKey('Escape')],
    ['a press outside', pressOutside],
  ])('closes with %s, without the dialog around it', async (_label, leave) => {
    const onClose = await openCalendar('2026-12-15');

    leave();

    await waitFor(() => {
      expect(screen.queryByRole('grid')).toBeNull();
    });
    expect(sent()).toBe('2026-12-15');
    expect(onClose).not.toHaveBeenCalled();
  });

  it('is in French too', async () => {
    await i18next.changeLanguage('fr');
    await showField('2026-12-15');
    typeKey('ArrowDown');
    await calendarIsReached();

    expect(reached()).toBe('mardi 15 décembre 2026');
    expect(field('Mois').textContent).toBe('Décembre');
    expect(screen.getAllByRole('columnheader').map((day) => day.textContent)[0]).toBe('lulundi');
  });
});
