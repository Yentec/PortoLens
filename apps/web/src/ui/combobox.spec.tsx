import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { StrictMode, useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { ComboboxField } from '../forms/combobox-field';
import { field, pressOutside, type, typeKey } from '../test/screen';
import { Button } from './button';
import { Combobox } from './combobox';
import { Dialog } from './dialog';

const OPTIONS = ['Alimentation', 'Courses', 'École', 'Épargne santé', 'Santé', 'Sœurs'].map(
  (label, index) => ({ value: `id-${index}`, label }),
);

/** The field in a dialog, as in the forms, with the focus. */
async function openForm(defaultValue?: string) {
  const onClose = vi.fn();
  const onSubmit = vi.fn();
  render(
    <StrictMode>
      <Dialog title="Add" onClose={onClose}>
        <form
          aria-label="Form"
          onSubmit={(event) => {
            event.preventDefault();
            onSubmit();
          }}
        >
          <ComboboxField
            name="category"
            label="Category"
            expected="Choose a category."
            options={OPTIONS}
            defaultValue={defaultValue}
          />
          <Button type="submit">Save</Button>
        </form>
      </Dialog>
    </StrictMode>,
  );
  await waitFor(() => {
    expect(document.activeElement).toBe(field('Category'));
  });
  return { onClose, onSubmit };
}

const sent = () =>
  new FormData(screen.getByRole<HTMLFormElement>('form', { hidden: true })).get('category');
/** Base UI opens the list as soon as the button of the mouse is down. */
function openList(): void {
  fireEvent.mouseDown(field('Category'));
  fireEvent.click(field('Category'));
}
const proposed = () => screen.queryAllByRole('option').map((option) => option.textContent);

describe('Combobox (ADR 0047)', () => {
  it.each(['Enter', 'Tab'])('chooses the first option found with the key %s', async (key) => {
    await openForm();
    expect(sent()).toBe('');

    type('Category', 'sante');
    expect(proposed()).toEqual(['Épargne santé', 'Santé']);
    typeKey(key);
    if (key === 'Tab') {
      // What the browser does next.
      screen.getByText('Save').focus();
    }

    await waitFor(() => {
      expect(proposed()).toEqual([]);
    });
    expect(field('Category').value).toBe('Épargne santé');
    expect(sent()).toBe('id-3');
  });

  it('chooses another one with the arrows', async () => {
    await openForm();
    type('Category', 'sante');

    typeKey('ArrowDown');
    typeKey('Enter');

    expect(field('Category').value).toBe('Santé');
    expect(sent()).toBe('id-4');
  });

  it('chooses the option that is pressed', async () => {
    await openForm();
    openList();
    expect(proposed()).toHaveLength(6);
    expect(within(screen.getByRole('listbox')).queryByRole('group')).toBeNull();

    const option = screen.getByRole('option', { name: 'Courses' });
    fireEvent.pointerDown(option);
    fireEvent.click(option);

    expect(sent()).toBe('id-1');
  });

  it.each([
    ['nothing is typed', openList],
    [
      'the search is erased',
      () => {
        type('Category', 'cou');
        type('Category', '');
      },
    ],
    [
      'only spaces are typed',
      () => {
        type('Category', 'cou');
        type('Category', ' ');
      },
    ],
  ])('chooses nothing with Tab when %s', async (_label, open) => {
    await openForm();
    open();
    expect(proposed()).toHaveLength(6);

    typeKey('Tab');

    expect(sent()).toBe('');
  });

  it('chooses nothing with Shift and Tab, which go back', async () => {
    await openForm();
    type('Category', 'cou');

    typeKey('Tab', true);

    expect(sent()).toBe('');
  });

  it('keeps what was chosen when a search finds nothing, and does not send the form', async () => {
    const { onSubmit } = await openForm('id-1');
    expect(field('Category').value).toBe('Courses');
    type('Category', 'zzz');
    expect(proposed()).toEqual([]);
    expect(screen.getByRole('status').textContent).toContain('Nothing found.');

    // False when the form would have been sent: jsdom does not send it for a key.
    expect(typeKey('Enter')).toBe(false);

    await waitFor(() => {
      expect(field('Category').value).toBe('Courses');
    });
    expect(sent()).toBe('id-1');
    // Nothing is searched any more: this time, the key sends the form.
    expect(typeKey('Enter')).toBe(true);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('does not send the form while the list is open, even when nothing is reached', async () => {
    await openForm();
    openList();

    expect(typeKey('Enter')).toBe(false);

    expect(sent()).toBe('');
  });

  it('keeps what is chosen with Escape once the list is closed, which leaves the dialog', async () => {
    const { onClose } = await openForm('id-1');

    typeKey('Escape');

    expect(sent()).toBe('id-1');
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('selects the name that is there, so that a search replaces it', async () => {
    await openForm('id-1');
    const input = field('Category');
    const selected = () => input.value.slice(input.selectionStart ?? 0, input.selectionEnd ?? 0);
    expect(selected()).toBe('Courses');

    input.setSelectionRange(3, 3);
    // False: a browser would remove the selection when the button of the mouse goes up.
    expect(fireEvent.mouseUp(input)).toBe(false);
    fireEvent.click(input);
    expect(selected()).toBe('Courses');

    type('Category', 'eco');
    typeKey('Enter');
    expect(selected()).toBe('École');

    type('Category', 'zzz');
    typeKey('Escape');
    await waitFor(() => {
      expect(selected()).toBe('École');
    });

    type('Category', 'sant');
    input.setSelectionRange(2, 2);
    expect(fireEvent.mouseUp(input)).toBe(true);
    fireEvent.click(input);
    expect(selected()).toBe('');
  });

  it('can be emptied', async () => {
    await openForm('id-1');

    type('Category', '');

    expect(sent()).toBe('');
  });

  it.each([
    ['Escape', () => typeKey('Escape')],
    ['a press outside', pressOutside],
  ])('closes with %s, without the dialog around it', async (_label, leave) => {
    const { onClose } = await openForm('id-1');
    openList();
    expect(proposed()).toHaveLength(6);

    leave();

    await waitFor(() => {
      expect(proposed()).toEqual([]);
    });
    expect(sent()).toBe('id-1');
    expect(onClose).not.toHaveBeenCalled();
  });

  it('may have its value kept by its caller, who learns when it is erased (ADR 0048)', () => {
    const onChange = vi.fn();
    const all = [{ value: '', label: 'All' }, ...OPTIONS];
    function Filter() {
      const [value, setValue] = useState('id-1');
      return (
        <>
          <label htmlFor="category">Category</label>
          <Combobox
            id="category"
            options={all}
            value={value}
            onChange={(chosen) => {
              onChange(chosen);
              setValue(chosen);
            }}
          />
          <button
            onClick={() => {
              setValue('id-5');
            }}
          >
            Families
          </button>
        </>
      );
    }
    render(<Filter />);
    expect(field('Category').value).toBe('Courses');

    type('Category', 'eco');
    typeKey('Enter');
    expect(onChange.mock.calls).toEqual([['id-2']]);
    fireEvent.click(screen.getByText('Families'));
    expect(field('Category').value).toBe('Sœurs');

    type('Category', '');
    typeKey('Escape');
    expect(onChange).toHaveBeenLastCalledWith('');
    expect(field('Category').value).toBe('All');
  });

  it('shows its options under their titles, and only those of the options that are found', async () => {
    const grouped = [
      { value: 'food', label: 'Food', group: 'Expenses' },
      { value: 'gifts', label: 'Gifts', group: 'Expenses' },
      { value: 'salary', label: 'Salary', group: 'Income' },
      { value: 'gifts-in', label: 'Gifts received', group: 'Income' },
    ];
    render(<ComboboxField name="category" label="Category" expected="" options={grouped} />);
    const shown = () =>
      within(screen.getByRole('listbox'))
        .getAllByRole('group')
        .map((group) => [
          document.getElementById(group.getAttribute('aria-labelledby') ?? '')?.textContent,
          ...within(group)
            .getAllByRole('option')
            .map(({ textContent }) => textContent),
        ]);
    field('Category').focus();
    openList();
    expect(shown()).toEqual([
      ['Expenses', 'Food', 'Gifts'],
      ['Income', 'Salary', 'Gifts received'],
    ]);

    type('Category', 'sal');
    expect(shown()).toEqual([['Income', 'Salary']]);

    type('Category', 'gif');
    typeKey('ArrowDown');
    typeKey('Enter');
    await waitFor(() => {
      expect(field('Category').value).toBe('Gifts received');
    });
  });

  it('covers the page while it is open: a browser would also give the press outside to the dialog', async () => {
    await openForm();
    const layers = () =>
      document.querySelectorAll('[role="presentation"][style*="inset: 0px"]').length;
    const before = layers();

    openList();

    expect(layers()).toBe(before + 1);
  });
});
