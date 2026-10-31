// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import MembersPage from './MembersPage';

afterEach(cleanup);

const person = (id, name, type, extra = {}) => ({
  id, name, type, gender: 'Female', skill: 'Advanced', active: true, ...extra,
});
const PEOPLE = [
  person('a', 'Ana Reyes', 'member'),
  person('b', 'Bo Cruz', 'guest', { gender: 'Male', skill: 'Beginner' }),
  person('c', 'Cy Lim', 'member', { active: false }),
];

function renderPage(members = PEOPLE) {
  const onAdd = vi.fn();
  const onUpdate = vi.fn();
  render(<MembersPage members={members} onAdd={onAdd} onUpdate={onUpdate} />);
  return { onAdd, onUpdate };
}

const section = (name) => screen.getByRole('region', { name: new RegExp(`^${name}`) });

describe('MembersPage', () => {
  it('lists active members and guests in their own sections', () => {
    renderPage();
    expect(within(section('Members')).getByText('Ana Reyes')).toBeTruthy();
    expect(within(section('Members')).queryByText('Cy Lim')).toBeNull();
    expect(within(section('Guests')).getByText('Bo Cruz')).toBeTruthy();
  });

  it('shows inactive people under Inactive and can reactivate them', async () => {
    const user = userEvent.setup();
    const { onUpdate } = renderPage();
    await user.click(screen.getByRole('button', { name: /Inactive/ }));
    expect(within(section('Members')).getByText('Cy Lim')).toBeTruthy();
    expect(screen.queryByText('Ana Reyes')).toBeNull();
    await user.click(screen.getByRole('switch', { name: 'Cy Lim active' }));
    expect(onUpdate).toHaveBeenCalledWith('c', { active: true });
  });

  it('adds a guest with a nickname, gender and skill level', async () => {
    const user = userEvent.setup();
    const { onAdd } = renderPage([]);
    await user.click(screen.getByRole('button', { name: '+ Add guest' }));
    await user.click(screen.getByRole('button', { name: 'Add guest' }));
    expect(screen.getByText('Enter a nickname.')).toBeTruthy();

    await user.type(screen.getByLabelText('Nickname'), '  Dee   Santos ');
    await user.click(screen.getByRole('button', { name: 'Add guest' }));
    expect(screen.getByText('Choose a gender.')).toBeTruthy();

    await user.click(screen.getByLabelText('Other'));
    await user.click(screen.getByLabelText('Beginner'));
    await user.click(screen.getByRole('button', { name: 'Add guest' }));
    expect(onAdd).toHaveBeenCalledWith({ name: 'Dee Santos', gender: 'Other', skill: 'Beginner' }, 'guest');
  });

  it('warns about a name already on the list', async () => {
    const user = userEvent.setup();
    const { onAdd } = renderPage();
    await user.click(screen.getByRole('button', { name: '+ Add member' }));
    await user.type(screen.getByLabelText('Nickname'), 'bo cruz');
    await user.click(screen.getByRole('button', { name: 'Add member' }));
    expect(screen.getByText('“Bo Cruz” is already on the list as a guest.')).toBeTruthy();
    expect(onAdd).not.toHaveBeenCalled();
  });

  it('edits someone and makes a guest a member', async () => {
    const user = userEvent.setup();
    const { onUpdate } = renderPage();
    await user.click(screen.getByRole('button', { name: 'Edit Ana Reyes' }));
    await user.click(screen.getByLabelText('Intermediate'));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(onUpdate).toHaveBeenCalledWith('a', { name: 'Ana Reyes', gender: 'Female', skill: 'Intermediate' });

    await user.click(screen.getByRole('button', { name: 'Make Bo Cruz a member' }));
    expect(onUpdate).toHaveBeenCalledWith('b', { type: 'member' });
  });

  it('searches by name', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.type(screen.getByLabelText('Search by nickname'), 'ana');
    expect(screen.getByText('Ana Reyes')).toBeTruthy();
    expect(screen.queryByText('Bo Cruz')).toBeNull();
  });

  it('deletes a guest only after their nickname is typed; members have no Delete', async () => {
    const user = userEvent.setup();
    const onDelete = vi.fn();
    render(<MembersPage members={PEOPLE} onAdd={() => {}} onUpdate={() => {}} onDelete={onDelete} />);
    expect(screen.queryByRole('button', { name: 'Delete Ana Reyes' })).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Delete Bo Cruz' }));
    const dialog = screen.getByRole('dialog', { name: 'Delete Bo Cruz?' });
    const confirm = within(dialog).getByRole('button', { name: 'Delete guest' });
    expect(confirm.disabled).toBe(true);
    await user.type(within(dialog).getByLabelText('Type their nickname to confirm'), 'bo cru');
    expect(confirm.disabled).toBe(true);
    await user.type(within(dialog).getByLabelText('Type their nickname to confirm'), 'z');
    await user.click(confirm);
    expect(onDelete).toHaveBeenCalledWith('b');
  });
});
