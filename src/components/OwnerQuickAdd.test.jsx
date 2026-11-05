// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import OwnerQuickAdd from './OwnerQuickAdd';

const person = (id, name, type = 'member') => ({ id, name, type, gender: 'Female', skill: 'Intermediate', active: true });
const members = [person('m1', 'Ana'), person('m2', 'Ben', 'guest'), person('m3', 'Cy'), person('m4', 'Dee'), person('m5', 'Eve')];

function setup({ ownerIds = ['m1', 'm2', 'm3'], players = [], capacity = 10, taking = 0 } = {}) {
  const onRegister = vi.fn();
  const onChangeList = vi.fn();
  render(
    <OwnerQuickAdd
      members={members}
      ownerIds={ownerIds}
      players={players}
      capacity={capacity}
      taking={taking}
      onRegister={onRegister}
      onChangeList={onChangeList}
    />
  );
  return { onRegister, onChangeList, user: userEvent.setup() };
}

describe('OwnerQuickAdd', () => {
  afterEach(cleanup);

  it('registers the people ticked, in list order', async () => {
    const { user, onRegister } = setup();
    await user.click(screen.getByRole('button', { name: 'My list' }));
    const dialog = screen.getByRole('dialog', { name: 'Register from my list' });
    expect(within(dialog).getByRole('button', { name: 'Register' }).disabled).toBe(true);

    await user.click(within(dialog).getByRole('checkbox', { name: 'Register Cy' }));
    await user.click(within(dialog).getByRole('checkbox', { name: 'Register Ana' }));
    expect(within(dialog).getByText(/2 selected · 10 spots left/)).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: 'Register 2' }));
    expect(onRegister).toHaveBeenCalledWith(['m1', 'm3']);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it("can't tick people already in the event, and Select all skips them", async () => {
    const { user, onRegister } = setup({ players: [{ id: 'p1', name: 'Ben', memberId: 'm2' }], taking: 1 });
    await user.click(screen.getByRole('button', { name: 'My list' }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByRole('checkbox', { name: 'Register Ben' }).disabled).toBe(true);
    expect(within(dialog).getByText('Already in')).toBeTruthy();
    await user.click(within(dialog).getByRole('checkbox', { name: 'Select all' }));
    await user.click(within(dialog).getByRole('button', { name: 'Register 2' }));
    expect(onRegister).toHaveBeenCalledWith(['m1', 'm3']);
  });

  it('says how many will join the waitlist when there are not enough spots', async () => {
    const { user } = setup({ capacity: 4, taking: 3 });
    await user.click(screen.getByRole('button', { name: 'My list' }));
    await user.click(screen.getByRole('checkbox', { name: 'Select all' }));
    expect(screen.getByText(/3 selected · 1 spot left: the last 2 will join the waitlist/)).toBeTruthy();
  });

  it('adds and removes people in Edit list', async () => {
    const { user, onChangeList } = setup({ ownerIds: ['m1'] });
    await user.click(screen.getByRole('button', { name: 'My list' }));
    await user.click(screen.getByRole('button', { name: 'Edit list' }));
    const dialog = screen.getByRole('dialog', { name: 'Edit my list' });

    await user.type(within(dialog).getByLabelText('Search Members & Guests'), 'de');
    await user.click(within(dialog).getByRole('button', { name: 'Add Dee to my list' }));
    expect(onChangeList).toHaveBeenLastCalledWith(['m1', 'm4']);

    await user.click(within(dialog).getByRole('button', { name: 'Remove Ana from my list' }));
    expect(onChangeList).toHaveBeenLastCalledWith([]);
  });

  it('says when the list is empty', async () => {
    const { user } = setup({ ownerIds: [] });
    await user.click(screen.getByRole('button', { name: 'My list' }));
    expect(screen.getByText(/Your list is empty/)).toBeTruthy();
  });
});
