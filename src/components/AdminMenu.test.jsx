// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import AdminMenu from './AdminMenu';

afterEach(cleanup);

function renderMenu(current = 'dashboard') {
  const onNavigate = vi.fn();
  const onLogout = vi.fn();
  render(<AdminMenu current={current} onNavigate={onNavigate} onLogout={onLogout} />);
  return { onNavigate, onLogout, button: screen.getByRole('button', { name: 'Menu' }) };
}

describe('AdminMenu', () => {
  it('opens to the four pages with the current one marked', async () => {
    const user = userEvent.setup();
    const { button } = renderMenu('open-plays');
    expect(screen.queryByRole('navigation', { name: 'Admin menu' })).toBeNull();

    await user.click(button);
    expect(button.getAttribute('aria-expanded')).toBe('true');
    const drawer = screen.getByRole('navigation', { name: 'Admin menu' });
    const pages = within(drawer).getAllByRole('listitem').map((li) => li.textContent);
    expect(pages).toEqual(['Dashboard', 'Members', 'Open Plays', 'Super Settings', 'Settings']);
    expect(within(drawer).getByRole('button', { name: 'Open Plays' }).getAttribute('aria-current')).toBe('page');
    expect(within(drawer).getByRole('button', { name: 'Members' }).getAttribute('aria-current')).toBeNull();
  });

  it('goes to a page and closes', async () => {
    const user = userEvent.setup();
    const { button, onNavigate } = renderMenu();
    await user.click(button);
    await user.click(screen.getByRole('button', { name: 'Members' }));
    expect(onNavigate).toHaveBeenCalledWith('members');
    expect(screen.queryByRole('navigation', { name: 'Admin menu' })).toBeNull();
  });

  it('closes with Escape, returning focus to the button', async () => {
    const user = userEvent.setup();
    const { button } = renderMenu();
    await user.click(button);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('navigation', { name: 'Admin menu' })).toBeNull();
    expect(document.activeElement).toBe(button);
  });

  it('logs out', async () => {
    const user = userEvent.setup();
    const { button, onLogout } = renderMenu();
    await user.click(button);
    await user.click(screen.getByRole('button', { name: 'Log out' }));
    expect(onLogout).toHaveBeenCalled();
  });
});
