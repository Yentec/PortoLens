import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { StrictMode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { Dialog } from './dialog';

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

  it('stays open after a press outside, which would lose what was typed', async () => {
    const onClose = await openDialog();

    const outside = document.querySelector('[role="presentation"]') ?? document.body;
    fireEvent.pointerDown(outside);
    fireEvent.mouseDown(outside);
    fireEvent.mouseUp(outside);
    fireEvent.click(outside);

    expect(onClose).not.toHaveBeenCalled();
  });
});
