import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import i18next from 'i18next';
import { StrictMode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { DateField } from '../forms/date-field';
import { choose, field, press, pressOutside } from '../test/screen';
import { Dialog } from './dialog';

const TODAY = '2026-12-29';

/** The field in a dialog, as in the forms, with its calendar open. */
async function openCalendar(defaultValue: string) {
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
  fireEvent.click(field('Day'));
  await waitFor(() => {
    expect(document.activeElement?.closest('table')).toBeTruthy();
  });
  return onClose;
}

const sent = () =>
  new FormData(screen.getByRole<HTMLFormElement>('form', { hidden: true })).get('date');
const reached = () => document.activeElement?.getAttribute('aria-label');
const typeKey = (key: string, shiftKey = false) =>
  fireEvent.keyDown(document.activeElement ?? expect.fail(), { key, shiftKey });
const isUnavailable = (name: string) =>
  screen.getByRole('button', { name }).getAttribute('aria-disabled');

describe('DatePicker (ADR 0044)', () => {
  it('opens on the chosen day, then sends another one', async () => {
    await openCalendar('2026-12-15');
    expect(reached()).toBe('Tuesday, December 15, 2026');
    expect(screen.getByRole('gridcell', { selected: true }).textContent).toBe('15');

    press('Monday, December 7, 2026');

    expect(screen.queryByRole('grid')).toBeNull();
    expect(sent()).toBe('2026-12-07');
    // The label alone would not say which day it is.
    expect(screen.getByRole('button', { name: 'Day December 7, 2026' })).toBe(field('Day'));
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

    await openCalendar('2026-12-15');

    expect(reached()).toBe('mardi 15 décembre 2026');
    expect(field('Mois').textContent).toBe('Décembre');
    expect(screen.getAllByRole('columnheader').map((day) => day.textContent)[0]).toBe('lulundi');
  });
});
