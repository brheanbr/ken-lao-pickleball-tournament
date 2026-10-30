// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { initialState } from '../state/tournamentReducer';
import Landing from './Landing';

afterEach(cleanup);

const DETAILS = { location: 'Court 5', capacity: 4 };
const results = {
  podium: [
    { name: 'Ava', wins: 4, losses: 0, diff: 18 },
    { name: 'Ben', wins: 3, losses: 1, diff: 9 },
    { name: 'Cy', wins: 2, losses: 2, diff: -1 },
  ],
  players: 8,
  matches: 6,
};
const EVENTS = [
  { ...DETAILS, id: 'live', name: 'Tonight', startsAt: '2026-10-30T18:00', status: 'live' },
  { ...DETAILS, id: 'draft', name: 'Next week', startsAt: '2026-11-06T18:00', status: 'draft' },
  { ...DETAILS, id: 'old', name: 'Two weeks ago', startsAt: '2026-10-16T18:00', status: 'ended', results },
  { ...DETAILS, id: 'quiet', name: 'Last week', startsAt: '2026-10-23T18:00', status: 'ended', results: { podium: [], players: 0, matches: 0 } },
];
const VIEWER = { isOrganizer: false, authPending: false, unlock: () => {}, lock: () => {} };
const ADMIN = { ...VIEWER, isOrganizer: true };
const liveState = {
  ...initialState,
  players: { 1: { id: '1', name: 'Dee', removed: false }, 2: { id: '2', name: 'Eve', removed: true } },
};

function renderLanding(props = {}) {
  const handlers = { onOpen: vi.fn(), onRegister: vi.fn(), onCreate: vi.fn() };
  render(
    <Landing events={EVENTS} liveState={liveState} status="live" organizer={VIEWER} {...handlers} {...props} />
  );
  return handlers;
}

describe('Landing', () => {
  it('features the live event with its open spots', async () => {
    const user = userEvent.setup();
    const { onOpen, onRegister } = renderLanding();
    expect(screen.getByRole('heading', { name: 'Tonight' })).toBeTruthy();
    expect(screen.getByText('1/4 players')).toBeTruthy();
    expect(screen.getByText('3 spots left')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Watch live →' }));
    expect(onOpen).toHaveBeenCalledWith('live');
    await user.click(screen.getByRole('button', { name: 'Register' }));
    expect(onRegister).toHaveBeenCalledWith('live');
  });

  it('shows each past event’s top three, newest event first, and opens it', async () => {
    const user = userEvent.setup();
    const { onOpen } = renderLanding();
    const past = screen.getByRole('region', { name: 'Past events' });
    const months = within(past).getAllByRole('heading', { level: 3 }).map((h) => h.textContent);
    expect(months).toEqual(['October 20262 events']);
    const cards = within(past).getAllByRole('button');
    expect(cards.map((c) => c.textContent)).toEqual([
      expect.stringContaining('Last week'),
      expect.stringContaining('Two weeks ago'),
    ]);
    expect(cards[0].textContent).toContain('No matches were recorded.');

    const podium = within(cards[1]).getByLabelText('Top players');
    expect(podium.textContent).toContain('1st: Ava');
    expect(podium.textContent).toContain('2nd: Ben');
    expect(podium.textContent).toContain('3rd: Cy');
    expect(podium.textContent).toContain('4W0L100% wins');
    expect(podium.textContent).toContain('2W2L50% wins');

    await user.click(cards[1]);
    expect(onOpen).toHaveBeenCalledWith('old');
  });

  it('groups past events by month, newest first', () => {
    const november = { ...EVENTS[2], id: 'nov', name: 'November night', startsAt: '2026-11-02T18:00' };
    renderLanding({ events: [...EVENTS, november] });
    const past = screen.getByRole('region', { name: 'Past events' });
    const months = within(past).getAllByRole('region');
    expect(months.map((m) => within(m).getByRole('heading').textContent)).toEqual([
      'November 20261 event',
      'October 20262 events',
    ]);
    expect(within(months[0]).getByText('November night')).toBeTruthy();
  });

  it('shows drafts and New event only to admins', () => {
    renderLanding();
    expect(screen.queryByText('Next week')).toBeNull();
    expect(screen.queryByRole('button', { name: '+ New event' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Admin' })).toBeTruthy();
    cleanup();

    renderLanding({ organizer: ADMIN, onRegister: null, menu: <button>Menu</button> });
    expect(screen.getByRole('heading', { name: 'Open Plays' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Menu' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Logout|Admin/ })).toBeNull();
    expect(screen.getByText('Next week')).toBeTruthy();
    expect(screen.getByRole('button', { name: '+ New event' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Register' })).toBeNull();
  });

  it('says when nothing is live', () => {
    renderLanding({ events: EVENTS.filter((e) => e.status === 'ended') });
    expect(screen.getByText('No event is live right now')).toBeTruthy();
  });
});
