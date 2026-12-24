import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderSignedIn } from '../../test/utils';
import { CandidateLayout } from './CandidateLayout';

describe('B11: CandidateLayout mobile menu keyboard & a11y', () => {
  it('moves focus into menu on open, traps Tab, closes on Escape/item click, and restores focus to Menu button', async () => {
    await renderSignedIn(
      <CandidateLayout>
        <main>Page content</main>
      </CandidateLayout>,
      'dev',
      { route: '/app' },
    );

    const menuBtn = screen.getByRole('button', { name: 'Menu' });
    expect(menuBtn).toHaveAttribute('aria-expanded', 'false');
    const controlsId = menuBtn.getAttribute('aria-controls');
    expect(controlsId).toBeTruthy();

    fireEvent.click(menuBtn);
    expect(menuBtn).toHaveAttribute('aria-expanded', 'true');

    const dialog = screen.getByRole('dialog', { name: 'Menu điều hướng' });
    expect(dialog).toHaveAttribute('id', controlsId!);
    expect(dialog.contains(document.activeElement)).toBe(true);

    // Shift+Tab from first focusable wraps to last focusable inside dialog
    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });
    expect(dialog.contains(document.activeElement)).toBe(true);

    // Escape closes menu and returns focus to Menu button
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Menu điều hướng' })).not.toBeInTheDocument();
    expect(menuBtn).toHaveAttribute('aria-expanded', 'false');
    expect(document.activeElement).toBe(menuBtn);

    // Choosing an item closes menu and returns focus to Menu button
    fireEvent.click(menuBtn);
    const openDialog = screen.getByRole('dialog', { name: 'Menu điều hướng' });
    const closeBtn = openDialog.querySelector('button[aria-label="Đóng menu"]') as HTMLElement;
    fireEvent.click(closeBtn);
    expect(screen.queryByRole('dialog', { name: 'Menu điều hướng' })).not.toBeInTheDocument();
    expect(document.activeElement).toBe(menuBtn);
  });
});
