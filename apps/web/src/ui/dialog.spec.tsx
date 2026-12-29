import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { StrictMode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { pressOutside } from '../test/screen';
import { Dialog } from './dialog';
import { Select } from './select';

async function openDialog() {
  const onClose = vi.fn();
  render(
    <StrictMode>
      <Dialog title="Add" onClose={onClose}>
        <input aria-label="Name" />
      </Dialog>
    </StrictMode>,
  );
  // It listens to the page from then on.
  await waitFor(() => {
    expect(document.activeElement).toBe(screen.getByLabelText('Name'));
  });
  return onClose;
}

describe('Dialog (ADR 0044)', () => {
  it('asks to be closed with Escape', async () => {
    const onClose = await openDialog();

    fireEvent.keyDown(screen.getByRole('dialog', { name: 'Add' }), { key: 'Escape' });

    expect(onClose).toHaveBeenCalledOnce();
  });

  it('asks to be closed with a press outside', async () => {
    const onClose = await openDialog();

    pressOutside();

    expect(onClose).toHaveBeenCalledOnce();
  });

  it('stays open when the press outside closes a list that is open in it', async () => {
    const onClose = vi.fn();
    render(
      <Dialog title="Add" onClose={onClose}>
        <Select aria-label="Kind" options={[{ value: 'a', label: 'A' }]} defaultValue="a" />
      </Dialog>,
    );
    const list = screen.getByRole('combobox', { name: 'Kind' });
    await waitFor(() => {
      expect(document.activeElement).toBe(list);
    });
    fireEvent.click(list);
    expect(screen.getByRole('listbox')).toBeDefined();

    pressOutside();

    await waitFor(() => {
      expect(screen.queryByRole('listbox')).toBeNull();
    });
    expect(onClose).not.toHaveBeenCalled();
  });

  it('stays open after a press inside', async () => {
    const onClose = await openDialog();

    const name = screen.getByLabelText('Name');
    fireEvent.pointerDown(name);
    fireEvent.mouseDown(name);
    fireEvent.mouseUp(name);
    fireEvent.click(name);

    expect(onClose).not.toHaveBeenCalled();
  });
});
