// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { initialState } from '../state/tournamentReducer';
import SuperSettings from './SuperSettings';

afterEach(cleanup);

const ev = (id, name, status, startsAt, extra = {}) => ({ id, name, status, startsAt, capacity: 16, signups: 8, ...extra });
const EVENTS = [
  ev('a', 'Year End', 'ended', '2026-10-31T18:00', { results: { matches: 12, podium: [], players: 8 } }),
  ev('b', 'Friday Night', 'live', '2026-11-06T18:00'),
  ev('c', 'Next Saturday', 'open', '2026-11-14T08:00'),
  ev('d', 'Planning', 'draft', '2026-11-21T08:00'),
];
const STATE = {
  ...initialState,
  matchHistory: [{ id: 1, courtId: 1, teams: [['Ana', 'Bo'], ['Cy', 'Di']], playerIds: ['1', '2', '3', '4'], scores: [11, 3], finishedAt: '2026-10-31T19:00:00Z' }],
};

function renderPage(props = {}) {
  const handlers = { onToggle: vi.fn(), onEditResult: vi.fn(), onDelete: vi.fn() };
  render(<SuperSettings events={EVENTS} openId={null} state={null} {...handlers} {...props} />);
  return handlers;
}

describe('SuperSettings', () => {
  it('lists every event newest first, filtered by status or name', async () => {
    const user = userEvent.setup();
    renderPage();
    const names = () => screen.getAllByRole('listitem').map((li) => li.querySelector('.ss-name').textContent);
    expect(names()).toEqual(['Planning', 'Next Saturday', 'Friday Night', 'Year End']);

    await user.click(screen.getByRole('button', { name: /^Past/ }));
    expect(names()).toEqual(['Year End']);
    await user.click(screen.getByRole('button', { name: /^All/ }));
    await user.type(screen.getByLabelText('Search events'), 'fri');
    expect(names()).toEqual(['Friday Night']);
  });

  it('opens one event at a time to show its match history, and corrects results', async () => {
    const user = userEvent.setup();
    const { onToggle, onEditResult } = renderPage({ openId: 'a', state: STATE });
    const open = screen.getByRole('button', { name: /Year End/, expanded: true });
    expect(open).toBeTruthy();
    expect(screen.getByText('Matches').previousSibling.textContent).toBe('1');

    await user.click(screen.getByRole('button', { name: 'Edit the result of match 1' }));
    const dialog = screen.getByRole('dialog', { name: 'Edit match 1' });
    await user.clear(within(dialog).getByLabelText('Score for Ana & Bo'));
    await user.type(within(dialog).getByLabelText('Score for Ana & Bo'), '5');
    await user.clear(within(dialog).getByLabelText('Score for Cy & Di'));
    await user.type(within(dialog).getByLabelText('Score for Cy & Di'), '11');
    await user.click(within(dialog).getByRole('button', { name: 'Save result' }));
    expect(onEditResult).toHaveBeenCalledWith(1, [5, 11]);

    await user.click(open);
    expect(onToggle).toHaveBeenCalledWith(null);
    await user.click(screen.getByRole('button', { name: /Friday Night/ }));
    expect(onToggle).toHaveBeenCalledWith('b');
  });

  it('deletes an event after a yes / no confirmation', async () => {
    const user = userEvent.setup();
    const { onDelete } = renderPage({ openId: 'b', state: STATE });
    await user.click(screen.getByRole('button', { name: 'Delete event' }));
    let dialog = screen.getByRole('dialog', { name: 'Delete “Friday Night”?' });
    expect(dialog.textContent).toContain('live right now');
    await user.click(within(dialog).getByRole('button', { name: 'No' }));
    expect(onDelete).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Delete event' }));
    dialog = screen.getByRole('dialog', { name: 'Delete “Friday Night”?' });
    await user.click(within(dialog).getByRole('button', { name: 'Yes, delete' }));
    expect(onDelete).toHaveBeenCalledWith('b');
  });
});
